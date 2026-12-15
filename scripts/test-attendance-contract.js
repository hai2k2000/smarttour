#!/usr/bin/env node
// Chấm công + ngày vào làm: tự chấm cho mình, bảng cả công ty cần attendance.view, ngày theo giờ Việt Nam.
const fs = require('fs');
const path = require('path');

const root = process.env.REPO_DIR || path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const schema = read('prisma/schema.prisma');
const migration = read('prisma/migrations/20261215120000_attendance_joined_at/migration.sql');
const controller = read('apps/api/src/modules/attendance/attendance.controller.ts');
const service = read('apps/api/src/modules/attendance/attendance.service.ts');
const appModule = read('apps/api/src/app.module.ts');
const auth = read('apps/api/src/modules/auth/auth.service.ts');
const security = read('apps/web/app/security/SecurityClient.tsx');
const workspace = read('apps/web/app/workspace/page.tsx');

assert(/model AttendanceRecord \{[\s\S]*@@unique\(\[userId, workDate\]\)/.test(schema), 'One attendance row per user per day.');
assert(/joinedAt\s+DateTime\?/.test(schema), 'User must have optional joinedAt.');
assert(migration.includes('ADD COLUMN "joinedAt"') && migration.includes('CREATE TABLE "AttendanceRecord"'), 'Migration must add joinedAt and AttendanceRecord.');
assert(migration.includes("WHERE existing.permission = 'auth.user.manage'"), 'attendance.view goes to roles that manage users.');
assert(!/DROP|DELETE FROM|TRUNCATE/i.test(migration), 'Attendance migration must not drop or delete data.');
assert(appModule.includes('AttendanceModule'), 'AttendanceModule must be registered.');
assert(/@Get\('team'\)\s*\n\s*@RequirePermissions\('attendance\.view'\)/.test(controller), 'Team sheet must require attendance.view.');
assert(/branchDepartmentScopeWhere\(\{ status: 'ACTIVE' \}, user\)/.test(service), 'Team sheet must follow the viewer data scope.');
assert(service.includes("timeZone: 'Asia/Ho_Chi_Minh'"), 'Work date must use Vietnam time.');
assert(/userId: user\.id/.test(service) && !/dto\.userId|query\.userId/.test(service), 'Users can only punch for themselves.');
assert(auth.includes("'joinedAt',") && auth.includes("this.optionalDate(dto[field], 'ngày vào làm')"), 'joinedAt must be editable and validated as a date.');
assert(security.includes('name="joinedAt" type="date"'), 'User form must edit joinedAt.');
assert(workspace.includes('href="/attendance"><Clock size={18} /> Chấm công'), 'Workspace quick action must open attendance.');
assert(!workspace.includes('value="Cập nhật thông tin"'), 'Workspace must show the real joined date.');

// Định dạng ngày theo giờ VN: 17:30 UTC ngày 14 là 00:30 ngày 15 ở Việt Nam.
const vn = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
assert(vn.format(new Date('2026-12-14T17:30:00Z')) === '2026-12-15', 'en-CA formatter must give YYYY-MM-DD in Vietnam time.');

console.log('attendance contract ok');
