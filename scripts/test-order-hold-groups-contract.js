// Contract + math check for FIT departure hold groups (nhóm giữ chỗ).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const schema = read('prisma/schema.prisma');
const helper = read('apps/api/src/modules/orders/order-hold-groups.ts');
const service = read('apps/api/src/modules/orders/orders.service.ts');
const controller = read('apps/api/src/modules/orders/orders.controller.ts');
const client = read('apps/web/app/orders/[type]/OrdersClient.tsx');
const panel = read('apps/web/app/orders/[type]/OrderHoldGroupsPanel.tsx');

expect(schema.includes('model OrderHoldGroup {') && schema.includes('enum OrderHoldGroupStatus {'), 'OrderHoldGroup model and status enum must exist');
expect(/holdGroupId\s+String\?/.test(schema.slice(schema.indexOf('model OrderMember {'))), 'OrderMember must link to a hold group');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261208160000_order_hold_groups/migration.sql')), 'hold group migration must exist');
for (const [route, verb] of [["@Post(':type/:id/hold-groups')", 'create'], ["@Put(':type/:id/hold-groups/:groupId')", 'update'], ["@Post(':type/:id/hold-groups/:groupId/status')", 'status']]) {
  const at = controller.indexOf(route);
  expect(at >= 0, `controller must expose hold group ${verb}`);
  expect(controller.slice(at, at + 200).includes("@RequirePermissions('order.manage')"), `hold group ${verb} must require order.manage`);
}
expect(helper.includes("if (order.type !== 'FIT_TOUR')"), 'hold groups must be limited to FIT orders');
expect(helper.includes('!order.allowOverbooking && order.seatTotal > 0'), 'groups must not exceed seats unless overbooking is allowed');
expect(helper.includes("status: 'HOLDING', holdUntil: { lt: now }"), 'stale HOLDING groups must expire');
expect(service.includes('this.lifecycle.assertEditable(order);') && service.includes('withHoldGroupOrder'), 'group changes must respect the order lock');
expect(service.includes('calculateOrderTotals(totalsInput, holdGroupRevenue(current.holdGroups))'), 'order update must keep group revenue in totals');
expect(service.includes('scopedDto.seatHeld = seats.seatHeld;'), 'form saves must not overwrite group-derived seats');
expect(service.includes("assertMemberGroups(scopedDto.members, current.holdGroups.map((group) => group.id))"), 'members can only point at groups of the same order');
expect(client.includes('<OrderHoldGroupsPanel order={holdOrder}'), 'FIT order form must render the hold groups panel');
expect(panel.includes('/hold-groups'), 'panel must call the hold group API');

const finance = read('apps/api/src/modules/finance/finance.service.ts');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261208180000_hold_group_receipts/migration.sql')), 'hold group receipt migration must exist');
expect(finance.includes("syncHoldGroupPayments(tx, receipt.orders.map((line) => line.holdGroupId), 'approve')"), 'approving a receipt must update its hold groups');
expect(finance.includes("syncHoldGroupPayments(tx, receipt.orders.map((line) => line.holdGroupId), 'cancel')"), 'cancelling a receipt must step hold groups back');
expect((finance.match(/assertReceiptHoldGroups\(tx, orders\)/g) || []).length === 2, 'receipt create/update must validate hold groups');
expect(helper.includes("receipt: { approvalStatus: 'APPROVED', reversalOfId: null, deletedAt: null }"), 'group paid must count approved receipts only, without reversal rows');
expect(panel.includes('holdGroupId: group.id') && panel.includes('/api/finance/receipts'), 'panel must create receipts tagged with the group');

// Math on the pure helpers.
const compiled = ts.transpileModule(helper, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(compiled, { module: mod, exports: mod.exports, require: () => ({}), Number, Math, Date, String });
const { groupAmount, summarizeHoldGroups } = mod.exports;
expect(groupAmount({ adultQty: 4, childQty: 1, adultPrice: 1900000, childPrice: 1500000, discount: 100000 }) === 9000000, 'group amount = qty x price + surcharge - discount');
expect(groupAmount({ adultQty: 1, adultPrice: 100, discount: 500 }) === 0, 'group amount never goes below 0');
const summary = summarizeHoldGroups([
  { status: 'HOLDING', adultQty: 3, childQty: 0, infantQty: 0, amount: 6000000 },
  { status: 'DEPOSITED', adultQty: 2, childQty: 1, infantQty: 1, amount: 5000000 },
  { status: 'CONFIRMED', adultQty: 1, childQty: 0, infantQty: 0, amount: 1000000 },
  { status: 'CANCELLED', adultQty: 5, childQty: 0, infantQty: 0, amount: 9000000 },
  { status: 'EXPIRED', adultQty: 2, childQty: 0, infantQty: 0, amount: 4000000 },
]);
expect(summary.seatHeld === 3 && summary.seatSold === 5, `seats held/sold wrong: ${JSON.stringify(summary)}`);
expect(summary.revenue === 12000000, `revenue must skip cancelled/expired groups: ${summary.revenue}`);

// Step 3: periodic expiry sweep and group paperwork.
const expiry = read('apps/api/src/modules/orders/order-hold-group-expiry.ts');
const ordersModule = read('apps/api/src/modules/orders/orders.module.ts');
const tourDocs = read('apps/api/src/modules/orders/order-tour-documents.ts');
expect(ordersModule.includes('OrderHoldGroupExpiryService'), 'orders module must register the hold group expiry sweep');
expect(expiry.includes("status: 'HOLDING', holdUntil: { lt: now }") && expiry.includes('FOR UPDATE') && expiry.includes('recalcOrderFromHoldGroups(tx, orderId)'), 'expiry sweep must lock each order and recalc seats');
expect(expiry.includes('unref') && expiry.includes('clearInterval'), 'expiry timer must not keep the process alive and must stop on shutdown');
const expiryOut = ts.transpileModule(expiry, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true } }).outputText;
const expiryMod = { exports: {} };
vm.runInNewContext(expiryOut, { module: expiryMod, exports: expiryMod.exports, process, require: (name) => (name === '@nestjs/common' ? { Injectable: () => () => undefined, Logger: class {} } : {}) });
const { holdGroupExpiryIntervalMs } = expiryMod.exports;
expect(holdGroupExpiryIntervalMs(undefined) === 300000 && holdGroupExpiryIntervalMs('0') === 0 && holdGroupExpiryIntervalMs('1000') === 30000 && holdGroupExpiryIntervalMs('abc') === 300000, 'expiry interval parsing wrong');
expect(tourDocs.includes('holdGroups: {') && tourDocs.includes('holdGroupId: row.holdGroupId'), 'tour documents must carry hold groups and member groups');
expect(panel.includes("printOrderTourDocument(popup, model, 'hold-confirmation', { holdGroupId: group.id })"), 'panel must print one group confirmation');

// Transfer to another departure and cancel with refund.
const transferAt = controller.indexOf("@Post(':type/:id/hold-groups/:groupId/transfer')");
expect(transferAt >= 0 && controller.slice(transferAt, transferAt + 200).includes("@RequirePermissions('order.manage')"), 'hold group transfer must require order.manage');
expect(helper.includes('export async function transferHoldGroup') && helper.includes("approvalStatus: { in: ['DRAFT', 'PENDING'] }"), 'transfer must refuse groups with receipts waiting for approval');
expect(helper.includes('applyOrderReceipt(tx, order.id, -paid)') && helper.includes('applyOrderReceipt(tx, target.id, paid)'), 'approved money must follow the group');
expect(helper.includes('tx.orderMember.updateMany') && helper.includes('tx.financeReceiptOrder.updateMany'), 'members and receipt lines must move with the group');
expect(helper.indexOf('recalcOrderFromHoldGroups(tx, target.id)') < helper.indexOf('applyOrderReceipt(tx, target.id, paid)'), 'target revenue must include the group before its money is added');
expect(service.includes('[id, targetOrderId].sort()') && service.includes('this.lifecycle.assertEditable(target)'), 'transfer must lock both orders in a stable order and respect settlement locks');
expect(panel.includes("voucherType: 'CUSTOMER_REFUND'") && panel.includes('refundAmount > num(group.paidAmount)'), 'cancel must offer a capped refund draft');
expect(!panel.includes('window.prompt(`Lý do hủy'), 'cancel must use the dialog, not a browser prompt');

if (failures.length) {
  console.error('Order hold groups contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order hold groups contract passed.');
