const fs = require('fs');
const assert = require('assert');
const read = (p) => fs.readFileSync(p, 'utf8');
const schema = read('prisma/schema.prisma');
const dto = read('apps/api/src/modules/orders/dto/order.dto.ts');
const centerDto = read('apps/api/src/modules/order-center/dto/order-center-query.dto.ts');
const center = read('apps/api/src/modules/order-center/order-center.service.ts');
const shell = read('apps/web/app/AppShell.tsx');
const client = read('apps/web/app/order-center/OrderCenterClient.tsx');
assert(schema.includes('enum SalesChannel'), 'SalesChannel enum missing');
assert(schema.includes('salesChannel') && schema.includes('@@index([salesChannel])'), 'Order salesChannel missing');
assert(dto.includes('@IsEnum(SalesChannel)'), 'order DTO validator missing');
assert(centerDto.includes('@IsEnum(SalesChannel)'), 'order center query validator missing');
assert(center.includes("salesChannel: query.salesChannel"), 'order center sales channel filter missing');
assert(center.includes('salesChannel: SalesChannel.OFFLINE') && center.includes('salesChannel: null'), 'offline null handling missing');
assert(shell.includes('/order-center?salesChannel=ONLINE'), 'Booking-Online menu missing');
assert(client.includes('K\u00eanh b\u00e1n'), 'sales channel UI missing');
for (const file of ['prisma/schema.prisma','apps/api/src/modules/orders/dto/order.dto.ts','apps/api/src/modules/order-center/dto/order-center-query.dto.ts','apps/api/src/modules/order-center/order-center.service.ts','apps/web/app/order-center/OrderCenterClient.tsx']) {
  const text = read(file);
  const relevant = text.split('\n').filter((line) => /Booking-Online|K\u00eanh b\u00e1n|enum SalesChannel|salesChannel: SalesChannel|salesChannel\?: SalesChannel/.test(line)).join('\n');
  assert(!/[A-Za-z\u00c0-\u1ef9]\?[ A-Za-z\u00c0-\u1ef9]/.test(relevant), `broken Vietnamese in sales-channel additions of ${file}`);
}
console.log('SALES_CHANNEL_CONTRACT_OK');
