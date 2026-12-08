// Contract for order list status tabs with counts (TourKit: Tất cả, Sắp chạy, Đang chạy, Hoàn thành, Hủy, Chưa thu hết, Chưa chi hết).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const buckets = read('apps/api/src/modules/orders/order-list-buckets.ts');
expect(buckets.includes("case 'COMPLETED': return { status: { in: ['COMPLETED', 'SETTLED'] } };"), 'settled orders count as completed');
expect(buckets.includes("case 'UNPAID': return { status: { not: 'CANCELLED' }, remainingRevenue: { gt: 0 } };"), 'unpaid tab uses remaining revenue and skips cancelled orders');
expect(buckets.includes("case 'UNPAID_COST': return { status: { not: 'CANCELLED' }, remainingCost: { gt: 0 } };"), 'unpaid cost tab uses remaining cost and skips cancelled orders');

const service = read('apps/api/src/modules/orders/orders.service.ts');
expect(service.includes('return branchDepartmentScopeWhere(where, user);') && service.includes('return orderListSummary(this.prisma, this.listWhere(typePath, query, user));'), 'counts must use the same data scope and search as the list');

const controller = read('apps/api/src/modules/orders/orders.controller.ts');
const summaryAt = controller.indexOf("@Get(':type/summary')");
expect(summaryAt >= 0 && summaryAt < controller.indexOf("@Get(':type/:id')"), 'summary route must come before :type/:id');
expect(controller.slice(summaryAt, summaryAt + 120).includes("@RequirePermissions('order.view')"), 'summary needs order.view');

const client = read('apps/web/app/orders/[type]/OrdersClient.tsx');
expect(client.includes('<OrderListTabs value={bucket} summary={summary} onChange={setBucket} />'), 'order list must show the status tabs');
expect(client.includes("if (bucket) params.set('bucket', bucket);") && client.includes('/summary?${summaryQuery}'), 'list reload must send the tab and load counts without it');

if (failures.length) {
  console.error('Order list buckets contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order list buckets contract passed.');
