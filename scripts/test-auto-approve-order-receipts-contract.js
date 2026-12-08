// Contract for auto-approving receipts created from orders (TourKit: bật/tắt tự động duyệt phiếu sinh từ đơn).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

expect(/model CompanySetting \{[\s\S]*?autoApproveOrderReceipts Boolean @default\(false\)/.test(read('prisma/schema.prisma')), 'auto-approve must be off by default');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261209190000_auto_approve_order_receipts/migration.sql')), 'migration must exist');

const approver = read('apps/api/src/modules/finance/finance-approver.ts');
expect(approver.includes('if (!receipt.fromOrder || receipt.approverId || !receipt.orders.length) return false;'), 'only order receipts without a named approver are auto-approved');
expect(approver.includes('if (receipt.orders.some((line) => !line.orderId)) return false;'), 'every line must belong to an order');

const service = read('apps/api/src/modules/finance/finance.service.ts');
expect(service.includes("const fromOrder = dto?.source === 'ORDER';"), 'source must be read before the write whitelist drops it');
expect(service.includes("return this.approveReceiptWithin(tx, receipt.id, `${actor} (tự động duyệt)`, user, 'Tự động duyệt phiếu thu sinh từ đơn hàng', true);"), 'auto-approval must post in the same transaction');
expect(service.includes("if (!auto) assertFinanceApprover(current, user, 'Phiếu thu');"), 'manual approval keeps the named-approver check');
expect(read('apps/api/src/modules/finance/dto/finance-body.dto.ts').includes("@IsIn(['ORDER'])"), 'receipt body must accept source=ORDER');

expect(read('apps/web/app/orders/[type]/OrderFinancePanel.tsx').includes("source: 'ORDER',"), 'order finance panel must mark its receipts');
expect(read('apps/web/app/orders/[type]/OrderHoldGroupsPanel.tsx').includes("source: 'ORDER',"), 'hold group receipts must be marked too');
expect(read('apps/web/app/settings/company/CompanySettingsClient.tsx').includes('Tự động duyệt phiếu thu tạo từ đơn hàng'), 'company settings must offer the switch');

if (failures.length) {
  console.error('Auto-approve order receipts contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Auto-approve order receipts contract passed.');
