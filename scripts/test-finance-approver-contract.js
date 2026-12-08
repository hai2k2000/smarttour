// Contract for the named approver ("Người duyệt") on finance receipts and payments.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const schema = read('prisma/schema.prisma');
const helper = read('apps/api/src/modules/finance/finance-approver.ts');
const service = read('apps/api/src/modules/finance/finance.service.ts');
const controller = read('apps/api/src/modules/finance/finance.controller.ts');
const client = read('apps/web/app/finance/FinanceClient.tsx');
const panel = read('apps/web/app/orders/[type]/OrderFinancePanel.tsx');

for (const model of ['FinanceReceipt', 'FinancePayment']) {
  const body = schema.slice(schema.indexOf(`model ${model} {`), schema.indexOf('\n}', schema.indexOf(`model ${model} {`)));
  expect(/approverId\s+String\?/.test(body), `${model} must have approverId`);
  expect(body.includes(`@relation("${model}Approver"`), `${model}.approver must relate to User`);
}
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261208140000_finance_approver/migration.sql')), 'approver migration must exist');
expect(helper.includes("permission: { in: ['*', approvePermission(kind)] }"), 'approver must hold the approve permission');
expect(helper.includes("status: 'ACTIVE'"), 'approver must be an active user with an active role');
expect(helper.includes("doc.approverId === user.id || userPermissions(user).has('*')"), 'only the named approver or a full admin may act');
expect((service.match(/assertFinanceApprover\(current, user, 'Phiếu thu'\)/g) || []).length === 2, 'receipt approve and reject must check the named approver');
expect((service.match(/assertFinanceApprover\(current, user, 'Phiếu chi'\)/g) || []).length === 2, 'payment approve and reject must check the named approver');
expect(service.includes("resolveFinanceApprover(tx, 'receipt', dto.approverId)") && service.includes("resolveFinanceApprover(tx, 'payment', dto.approverId)"), 'create/update must validate the approver');
expect(service.includes('withApproverQuery(query, user)'), 'approverId=me must map to the signed-in user');
for (const kind of ['receipt', 'payment']) {
  const route = controller.indexOf(`@Get('${kind}s/approvers')`);
  expect(route >= 0 && route < controller.indexOf(`@Get('${kind}s/:id')`), `${kind}s/approvers route must exist before ${kind}s/:id`);
  expect(controller.slice(route, route + 200).includes(`@RequirePermissions('finance.${kind}.view')`), `${kind}s/approvers must require finance.${kind}.view`);
}
expect(client.includes('<option value="me">Chờ tôi duyệt</option>'), 'Finance filters must offer "Chờ tôi duyệt"');
expect(client.includes("!approverId || approverId === user?.id || can('*')"), 'Finance row actions must lock vouchers named for someone else');
expect(panel.includes('approverId: receiptDraft.approverId || undefined') && panel.includes('approverId: paymentDraft.approverId || undefined'), 'order finance drafts must send the approver');

if (failures.length) {
  console.error('Finance approver contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Finance approver contract passed.');
