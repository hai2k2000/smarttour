#!/usr/bin/env node
// Đăng nhập chung với DiDi Work trên Postgres thật: ghép tài khoản, chuyển phòng ban, thoát phiên.
// Cần cơ sở dữ liệu trống đã chạy migration và API đã build:
//   DATABASE_URL=postgresql://.../smarttour_sso_test npx prisma migrate deploy
//   npm run build --workspace @smarttour/api && DATABASE_URL=... node scripts/test-didi-work-sso-flows.js
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const database = new URL(process.env.DATABASE_URL || 'postgresql://x/none').pathname.slice(1);
if (!database.endsWith('_test')) throw new Error('Chỉ chạy trên cơ sở dữ liệu có tên kết thúc bằng _test');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'apps/api/dist');
const { PrismaService } = require(path.join(dist, 'database/prisma.service'));
const { AuthService } = require(path.join(dist, 'modules/auth/auth.service'));
const { AuthSessionService } = require(path.join(dist, 'modules/auth/auth-session.service'));

async function main() {
  const prisma = new PrismaService();
  await prisma.$connect();
  const sessions = new AuthSessionService(prisma);
  const auth = new AuthService(prisma, sessions);
  const request = { headers: {}, ip: '127.0.0.1' };
  const row = (username) => prisma.user.findFirst({ where: { username }, include: { roles: { include: { role: true } } } });
  const live = (userId) => prisma.userSession.count({ where: { userId, revokedAt: null } });
  try {
    for (const [code, permissions] of [['super_admin', ['*']], ['sales', ['order.view']], ['operation', ['order.manage']], ['accounting', ['finance.view']]]) {
      const role = await prisma.role.upsert({ where: { code }, update: {}, create: { code, name: code } });
      for (const permission of permissions) {
        await prisma.rolePermission.createMany({ data: [{ roleId: role.id, permission }], skipDuplicates: true });
      }
    }
    const make = async (username, roleCode) => prisma.user.create({
      data: { username, email: `${username}@x.vn`, name: username, passwordHash: 'x', roles: { create: { role: { connect: { code: roleCode } } } } },
    });

    // Tài khoản có sẵn: trùng tên đăng nhập không đủ để vào, dù là quản trị hay nhân viên.
    const admin = await make('admin', 'super_admin');
    const accountant = await make('ketoan1', 'accounting');
    const person = { username: 'admin', userId: 'dw-admin', name: 'Admin', department: 'BOD' };
    assert.strictEqual(await auth.ssoLogin(person, request), 'confirm');
    assert.strictEqual(await auth.ssoLogin({ ...person, userId: undefined }, request), 'confirm', 'mã của bản DiDi Work cũ cũng không được vào');
    assert.strictEqual(await auth.ssoLogin({ username: 'ketoan1', userId: 'dw-x', name: 'X', department: 'Kế toán' }, request), 'confirm');
    assert.strictEqual(await live(admin.id) + await live(accountant.id), 0);
    await prisma.userSession.create({ data: { userId: accountant.id, tokenHash: 'own', expiresAt: new Date(Date.now() + 60000) } });
    assert.deepStrictEqual(await auth.revokeSsoSessions({ username: 'ketoan1', userId: 'dw-x' }), { revoked: false });
    assert.strictEqual(await live(accountant.id), 1, 'người trùng tên không thoát được phiên của tài khoản chưa ghép');

    // Người đã vào bằng DiDi Work trước bản này được migration đánh dấu đã ghép.
    await prisma.auditLog.create({ data: { actorId: admin.id, action: 'LOGIN', entity: 'User', entityId: admin.id, metadata: { via: 'didi-work', sessionIssued: true } } });
    const sql = fs.readFileSync(path.join(root, 'prisma/migrations/20270102170000_didi_work_account_link/migration.sql'), 'utf8');
    await prisma.$executeRawUnsafe(sql.slice(sql.indexOf('UPDATE "User"')));
    assert.ok((await row('admin')).didiWorkLinkedAt);
    assert.strictEqual((await row('ketoan1')).didiWorkLinkedAt, null);
    assert.ok((await auth.ssoLogin(person, request)).token);
    assert.strictEqual((await row('admin')).didiWorkUserId, 'dw-admin');
    assert.strictEqual(await auth.ssoLogin({ ...person, userId: 'dw-other' }, request), null, 'người DiDi Work khác trùng tên bị chặn');
    assert.ok((await auth.ssoLogin({ ...person, userId: undefined }, request)).token, 'bản DiDi Work cũ vẫn vào được tài khoản đã ghép');

    // Quản trị cho ghép rồi bỏ ghép.
    const actor = { id: admin.id };
    await auth.updateUser(accountant.id, { didiWorkLinked: true }, actor);
    assert.ok((await auth.ssoLogin({ username: 'ketoan1', userId: 'dw-kt', name: 'KT', department: 'Kế toán' }, request)).token);
    await auth.updateUser(accountant.id, { name: 'Kế toán 1' }, actor);
    assert.strictEqual((await row('ketoan1')).didiWorkUserId, 'dw-kt', 'sửa hồ sơ không bỏ ghép');
    await auth.updateUser(accountant.id, { didiWorkLinked: false }, actor);
    assert.strictEqual(await live(accountant.id), 0, 'bỏ ghép thì thoát phiên');
    assert.strictEqual(await auth.ssoLogin({ username: 'ketoan1', userId: 'dw-kt', name: 'KT', department: 'Kế toán' }, request), 'confirm');

    // Người mới: tạo tài khoản theo phòng ban, chuyển phòng thì đổi quyền theo.
    const lan = { username: 'lan', userId: 'dw-lan', name: 'Lan', department: 'Phòng Kinh doanh' };
    const both = await Promise.all([auth.ssoLogin(lan, request), auth.ssoLogin(lan, request)]);
    assert.ok(both.every((result) => result && result.token), 'hai lần vào đầu tiên cùng lúc đều được');
    let current = await row('lan');
    assert.deepStrictEqual([current.department, current.roles.map((item) => item.role.code)], ['Nhân viên kinh doanh', ['sales']]);
    await auth.ssoLogin({ ...lan, department: 'Kế toán' }, request);
    current = await row('lan');
    assert.deepStrictEqual([current.department, current.roles.map((item) => item.role.code)], ['Kế toán', ['accounting']]);
    // Vai trò đã chỉnh tay thì giữ nguyên.
    const extra = await prisma.role.findUnique({ where: { code: 'operation' } });
    await prisma.userRole.create({ data: { userId: current.id, roleId: extra.id } });
    await auth.ssoLogin({ ...lan, department: 'Phòng Kinh doanh' }, request);
    current = await row('lan');
    assert.deepStrictEqual([current.department, current.roles.length, current.didiWorkDepartment], ['Kế toán', 2, 'Phòng Kinh doanh']);

    // Lệnh thoát phiên gửi lại muộn không thoát phiên mới hơn.
    await sessions.revokeUserSessions(current.id);
    await auth.ssoLogin(lan, request);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const before = new Date();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await auth.ssoLogin(lan, request);
    assert.strictEqual(await live(current.id), 2);
    await auth.revokeSsoSessions({ username: 'lan', userId: 'dw-lan', before });
    assert.strictEqual(await live(current.id), 1);
    assert.deepStrictEqual(await auth.revokeSsoSessions({ username: 'lan', userId: 'dw-other' }), { revoked: false });
    assert.deepStrictEqual(await auth.revokeSsoSessions({ username: 'lan' }), { revoked: true }, 'bản DiDi Work cũ chỉ gửi tên');
    assert.strictEqual(await live(current.id), 0);
    console.log('OK_DIDI_WORK_SSO_FLOWS');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('FAIL_DIDI_WORK_SSO_FLOWS', error);
  process.exit(1);
});
