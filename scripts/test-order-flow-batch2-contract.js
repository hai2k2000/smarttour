const assert = require('assert');
const fs = require('fs');
const ts = require('typescript');
const read = (file) => fs.readFileSync(file, 'utf8');

// Migration: additive, one live tour per order, installment -> receipt link.
const migration = read('prisma/migrations/20261206170000_order_tour_receipt_links/migration.sql');
assert(!/\b(DROP|DELETE|UPDATE)\b/.test(migration.replace(/ON (UPDATE CASCADE|DELETE SET NULL)/g, '')), 'migration must be additive');
assert(/CREATE UNIQUE INDEX "Tour_orderId_live_key" ON "Tour"\("orderId"\) WHERE "orderId" IS NOT NULL AND "deletedAt" IS NULL/.test(migration));
assert(migration.includes('ADD COLUMN "receiptId" TEXT') && migration.includes('ON DELETE SET NULL'));
const schema = read('prisma/schema.prisma');
const installment = schema.slice(schema.indexOf('model OrderPaymentInstallment {'), schema.indexOf('}', schema.indexOf('model OrderPaymentInstallment {')));
assert(/receipt\s+FinanceReceipt\?\s+@relation\(fields: \[receiptId\], references: \[id\], onDelete: SetNull\)/.test(installment));

// Tour type mapping (pure helper).
const syncSource = read('apps/api/src/modules/orders/order-tour-sync.ts');
const mod = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(syncSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports, () => ({}));
assert.strictEqual(mod.exports.tourTypeForOrder('GIT_COMBO'), 'GIT');
assert.strictEqual(mod.exports.tourTypeForOrder('LANDTOUR'), 'LANDTOUR');
for (const type of ['FIT_TOUR', 'HOTEL_BOOKING', 'SINGLE_SERVICE', 'FLIGHT_ORDER', 'VISA_ORDER']) assert.strictEqual(mod.exports.tourTypeForOrder(type), 'FIT');
assert(syncSource.includes('systemCode: candidate') || syncSource.includes('nextSystemCode'), 'tour code reuses the order code with a suffix when taken');

// Orders: tour created with the order, kept in sync, delete guarded.
const service = read('apps/api/src/modules/orders/orders.service.ts');
assert(service.includes('await ensureOrderTour(tx, order, user?.id)'), 'create makes the tour');
assert((service.match(/await syncOrderTour\(tx, /g) || []).length >= 4, 'update, status, settle and unlock sync the tour');
const remove = service.slice(service.indexOf('async remove('), service.indexOf('async updateStatus('));
assert(remove.includes('financeReceipt.findFirst') && remove.includes('financePayment.findFirst') && remove.includes('financeInvoice.findFirst'), 'delete is blocked by live finance documents');
assert(remove.indexOf('tour.updateMany') > remove.indexOf('throw new BadRequestException'), 'tour is soft-deleted only after the guard');

// Finance and operations reuse the order tour; overpayment refused.
const links = read('apps/api/src/modules/finance/finance-order-links.ts');
assert(links.includes('return tour?.id || ensureOrderTour(tx, order);'));
const applyReceipt = links.slice(links.indexOf('export async function applyOrderReceipt'), links.indexOf('export async function applyOrderPayment'));
assert(/amount > 0 && Number\(order\.totalRevenue\) > 0 && Number\(order\.paidAmount\) \+ amount > Number\(order\.totalRevenue\) \+ 0\.5/.test(applyReceipt));
assert(read('apps/api/src/modules/operations/operations.service.ts').includes('const orderTourId = await ensureOrderTour(tx, order, actor);'));
const tourCore = read('apps/api/src/modules/tours/tour-core.service.ts');
assert(tourCore.includes('await this.ensureOrder(tx, dto.orderId, user, tourId);') && tourCore.includes("id: { not: tourId }"));

// Installments link their receipt by id, not by title.
const reminders = read('apps/api/src/modules/payment-reminders/payment-reminders.service.ts');
assert(!reminders.includes('receiptName: title, deletedAt'), 'no more title matching');
assert(reminders.includes('where: { id: current.receiptId, deletedAt: null') && reminders.includes('data: { receiptId: created.id }'));

console.log('order flow batch 2 contract: PASS');
