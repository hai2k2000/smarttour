const fs = require('fs');

function read(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

function includes(source, text, message) {
  if (!source.includes(text)) throw new Error(message);
}

const schema = read('prisma/schema.prisma');
const dto = read('apps/api/src/modules/orders/dto/order.dto.ts');
const sync = read('apps/api/src/modules/orders/order-children-sync.ts');
const service = read('apps/api/src/modules/orders/orders.service.ts');
const mapper = read('apps/api/src/modules/orders/order-data-mapper.ts');
const web = read('apps/web/app/orders/[type]/OrdersClient.tsx');

// Guide advance and settlement per tour (TourKit: tạm ứng, thu hộ, chi hộ, trả tour).
for (const field of ['advanceAmount', 'collectedAmount', 'spentAmount', 'settlementStatus']) {
  includes(schema, `  ${field}`, `OrderGuide must store ${field}.`);
  includes(dto, `${field}?:`, `OrderGuideDto must accept ${field}.`);
  includes(sync, `${field}:`, `guideData must save ${field}.`);
  includes(web, `'${field}'`, `Order form guide rows must show ${field}.`);
}
includes(read('prisma/migrations/20261211090000_order_guide_settlement/migration.sql'), '"settlementStatus"', 'Guide settlement migration must add settlementStatus.');
includes(dto, "@IsIn(['', 'SETTLED'])", 'Guide settlement status must be limited to known values.');
includes(web, 'export function guideBalance', 'Order form must compute what each guide owes or is owed.');
includes(web, '<GuideSettlementSummary', 'Order form must show the guide settlement summary.');

// Profit split among staff (TourKit: Phân chia lợi nhuận).
includes(schema, 'model OrderProfitShare {', 'Prisma must define OrderProfitShare.');
includes(schema, 'profitShares      OrderProfitShare[]', 'Order must relate to profit shares.');
includes(read('prisma/migrations/20261211100000_order_profit_shares/migration.sql'), 'ON DELETE CASCADE', 'Profit shares must be removed with their order.');
includes(dto, 'class OrderProfitShareDto', 'Orders DTO must accept profit shares.');
includes(dto, '@Max(100) percent?: number;', 'A profit share percent must be at most 100.');
includes(sync, 'export function assertProfitShareTotal', 'API must reject profit splits above 100%.');
const assertCalls = sync.split('assertProfitShareTotal(dto.profitShares)').length - 1;
if (assertCalls !== 2) throw new Error('Profit split total must be checked on both create and update.');
includes(service, "profitShares: { orderBy: { sortOrder: 'asc' } }", 'Order detail and edit must load profit shares.');
includes(service, "'profitShares',", 'Order logs must omit raw profit share rows.');
includes(mapper, 'profitShares: order.profitShares?.map(', 'Copying an order must copy its profit split.');
includes(web, "name=\"profitShares\"", 'Order form must show profit share rows.');
includes(web, 'export function profitShareAmounts', 'Order form must compute each staff share from profit.');

console.log('Order guide settlement and profit share contract passed.');
