// Contract for group flight orders (TourKit: vé máy bay đoàn, hạn cọc / điền tên / xuất vé với hãng).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const schema = read('prisma/schema.prisma');
expect(/enum OrderType \{[\s\S]*?GROUP_FLIGHT[\s\S]*?\}/.test(schema), 'OrderType must include GROUP_FLIGHT');
for (const field of ['airline', 'depositAmount', 'depositDeadline', 'nameDeadline', 'ticketDeadline']) {
  expect(new RegExp(`model Order \\{[\\s\\S]*?\\n  ${field}\\s`).test(schema), `Order must store ${field}`);
}
expect(/model OrderMember \{[\s\S]*?ticketNumber\s+String\?/.test(schema), 'members must store the ticket number');
const migration = read('prisma/migrations/20261209170000_group_flight_orders/migration.sql');
expect(migration.includes(`ALTER TYPE "OrderType" ADD VALUE 'GROUP_FLIGHT'`), 'migration must add the order type');

const service = read('apps/api/src/modules/orders/orders.service.ts');
expect(service.includes("'group-flights': 'GROUP_FLIGHT'"), 'API must route /orders/group-flights');
expect(service.includes("(type === 'FLIGHT_ORDER' || type === 'GROUP_FLIGHT') && orderDto.ticketStatus === undefined"), 'new group flights start as HOLDING');
expect(read('apps/api/src/modules/orders/order-codes.ts').includes("GROUP_FLIGHT: 'VD{YY}{MM}{DD}-{SEQ3}'"), 'group flights need a default code pattern');
expect(read('apps/api/src/modules/orders/order-lifecycle.ts').includes('GROUP_FLIGHT: FLIGHT_ORDER_STATUS_TRANSITIONS'), 'group flights follow flight status rules');
const mapper = read('apps/api/src/modules/orders/order-data-mapper.ts');
expect(mapper.includes("ticketDeadline: date(dto.ticketDeadline, 'ticketDeadline')"), 'mapper must save the ticketing deadline');
expect(read('apps/api/src/modules/orders/order-children-sync.ts').includes('ticketNumber: text(item.ticketNumber)'), 'member sync must keep ticket numbers');

const config = read('apps/web/app/orders/order-config.ts');
expect(config.includes("'group-flights'") && config.includes("GROUP_FLIGHT: 'group-flights'"), 'web must have the group flights route');
expect(read('apps/web/app/AppShell.tsx').includes("orderMenuItem('group-flights')"), 'menu Vé Máy Bay must list group flights');

const helper = read('apps/web/app/orders/[type]/group-flight.ts');
expect(helper.includes("const depositDone = deposit > 0 ? paid >= deposit : paid > 0;"), 'deposit is done once approved payments cover it');
expect(helper.includes("const ticketDone = input.ticketStatus === 'ISSUED'"), 'ticketing is done when tickets are issued');
const client = read('apps/web/app/orders/[type]/OrdersClient.tsx');
expect(client.includes("<GroupFlightProgress steps={groupFlightSteps("), 'order form must show the deadline progress');
expect(client.includes("id: 'nextDeadline', header: 'Hạn kế tiếp'"), 'group flight list must show the next deadline');
expect(client.includes("['ticketNumber','Số vé']"), 'passenger table must take ticket numbers');

if (failures.length) {
  console.error('Group flight orders contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Group flight orders contract passed.');
