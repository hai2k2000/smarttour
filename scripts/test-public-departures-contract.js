const assert = require('assert');
const fs = require('fs');
const ts = require('typescript');
const read = (file) => fs.readFileSync(file, 'utf8');

// Schema and migration: additive public fields on Order.
const schema = read('prisma/schema.prisma');
const order = schema.slice(schema.indexOf('model Order {'), schema.indexOf('}', schema.indexOf('model Order {')));
assert(/publicSchedule\s+Boolean\s+@default\(false\)/.test(order), 'Order.publicSchedule missing');
assert(/publicPrice\s+Decimal\?\s+@db\.Decimal\(18, 2\)/.test(order), 'Order.publicPrice missing');
assert(order.includes('@@index([publicSchedule, startDate])'), 'public schedule index missing');
const migration = read('prisma/migrations/20261206120000_order_public_schedule/migration.sql');
assert(migration.includes('ADD COLUMN "publicSchedule" BOOLEAN NOT NULL DEFAULT false') && migration.includes('ADD COLUMN "publicPrice" DECIMAL(18,2)'));
assert(!/DROP|DELETE|UPDATE/i.test(migration), 'migration must be additive');

// Orders accept and persist the two fields.
const dto = read('apps/api/src/modules/orders/dto/order.dto.ts');
assert(dto.includes('@IsBoolean() publicSchedule?: boolean') && dto.includes('@Min(0) publicPrice?: number'));
const mapper = read('apps/api/src/modules/orders/order-data-mapper.ts');
assert(mapper.includes('publicSchedule: dto.publicSchedule') && mapper.includes('publicPrice: dto.publicPrice'));

// Public endpoint: no login, safe fields only, bounded.
const controller = read('apps/api/src/modules/order-center/public-departures.controller.ts');
assert(controller.includes('@Public()') && controller.includes("@Controller('public/departures')"));
const service = read('apps/api/src/modules/order-center/public-departures.service.ts');
const select = service.slice(service.indexOf('select: {'), service.indexOf('},', service.indexOf('select: {')));
for (const field of ['customerName', 'customerPhone', 'customerId', 'totalRevenue', 'totalCost', 'profit', 'operatorOwner', 'note', 'branch', 'paidAmount']) {
  assert(!new RegExp('\\b' + field + '\\b').test(select), 'public select must not expose ' + field);
}
assert(service.includes('publicSchedule: true') && service.includes('deletedAt: null'), 'only published, live departures');
assert(service.includes('OrderStatus.UPCOMING, OrderStatus.RUNNING'), 'only upcoming/running departures');
const query = read('apps/api/src/modules/order-center/dto/public-departures-query.dto.ts');
for (const token of ['@MaxLength(100)', '@IsDateString()', '@IsIn(PUBLIC_DEPARTURE_STATUSES)', '@Max(1000)']) assert(query.includes(token), 'query DTO missing ' + token);
assert(read('scripts/audit-route-permissions.js').includes('public-departures.controller.ts:list'));

// Seat helpers.
const helpers = read('apps/api/src/modules/order-center/public-departures.ts');
const mod = { exports: {} };
new Function('module', 'exports', ts.transpileModule(helpers, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
const { seatsLeft, isFull, vietnamTodayStart } = mod.exports;
assert.strictEqual(seatsLeft({ seatTotal: 20, seatSold: 15, seatHeld: 3 }), 2);
assert.strictEqual(seatsLeft({ seatTotal: 20, seatSold: 18, seatHeld: 5 }), 0);
assert.strictEqual(isFull({ seatTotal: 20, seatSold: 20, seatHeld: 0 }), true);
assert.strictEqual(isFull({ seatTotal: 0, seatSold: 0, seatHeld: 0 }), false, 'uncapped departures stay open');
assert.strictEqual(vietnamTodayStart(new Date('2026-12-05T18:30:00Z')).toISOString(), '2026-12-05T17:00:00.000Z');

// Web: public route, no app shell, order form fields.
assert(read('apps/web/proxy.ts').includes("'/lich-khoi-hanh'"), 'proxy must allow the public page');
assert(read('apps/web/app/AppShell.tsx').includes("startsWith('/lich-khoi-hanh')"), 'public page must skip the app shell');
const client = read('apps/web/app/lich-khoi-hanh/PublicDeparturesClient.tsx');
assert(client.includes("fetch('/api/public/departures?") && !client.includes('authFetch'), 'public page must not use auth');
const orders = read('apps/web/app/orders/[type]/OrdersClient.tsx');
assert(orders.includes("register('publicSchedule')") && orders.includes("register('publicPrice')"));

console.log('public departures contract: PASS');
