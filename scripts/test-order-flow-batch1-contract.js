const assert = require('assert');
const fs = require('fs');
const ts = require('typescript');
const read = (file) => fs.readFileSync(file, 'utf8');

// Load the order mapper with its Nest/Prisma imports stubbed, so pure helpers can be called.
function loadMapper() {
  class BadRequestException extends Error {}
  const source = read('apps/api/src/modules/orders/order-data-mapper.ts');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const mod = { exports: {} };
  const requireStub = (name) => (name === '@nestjs/common' ? { BadRequestException } : {});
  new Function('module', 'exports', 'require', output)(mod, mod.exports, requireStub);
  return { ...mod.exports, BadRequestException };
}
const mapper = loadMapper();

// 1. Paid amounts come from finance: the order form cannot overwrite them.
const merged = mapper.mergeOrderTotalsInput({ paidAmount: '5000000', paidCost: '2000000', salesItems: [], operationItems: [] }, { paidAmount: 0, paidCost: 0 });
assert.strictEqual(merged.paidAmount, 5000000);
assert.strictEqual(merged.paidCost, 2000000);
const service = read('apps/api/src/modules/orders/orders.service.ts');
assert(service.includes('calculateOrderTotals({ ...orderDto, paidAmount: 0, paidCost: 0 })'), 'new orders start unpaid');

// 2. Explicit null clears nullable columns; required columns refuse null; undefined keeps the stored date.
const cleared = mapper.toOrderData({ endDate: null, tourCode: null, note: null, publicPrice: null });
assert.strictEqual(cleared.endDate, null);
assert.strictEqual(cleared.tourCode, null);
assert.strictEqual(cleared.note, null);
assert.strictEqual(cleared.publicPrice, null);
assert.throws(() => mapper.toOrderData({ name: null }), mapper.BadRequestException);
const dates = mapper.mergeOrderDateInput({ startDate: '2026-12-10T00:00:00.000Z', endDate: '2026-12-12T00:00:00.000Z' }, { endDate: null });
assert.strictEqual(dates.endDate, null);
assert.strictEqual(dates.startDate, '2026-12-10T00:00:00.000Z');

// 3. Finance codes: one counter for all branches, skip codes already taken.
const finance = read('apps/api/src/modules/finance/finance.service.ts');
assert(finance.includes('financeCodeTaken') && finance.includes('nextSequenceCode'), 'finance codes must skip taken numbers');
const sequence = finance.slice(finance.indexOf('private async nextSequenceCode'), finance.indexOf('private async customerLedgerSummaryFromDb'));
assert(/month,\s*null,\s*\);/.test(sequence), 'finance counter must not be split by branch');

// 4. A supplier payment request pays exactly one supplier.
assert(read('apps/api/src/modules/operations/operations.service.ts').includes('if (supplierIds.length > 1) throw new BadRequestException'));

// 5. SETTLED only through the settle endpoint (needs order.settle).
const updateStatus = service.slice(service.indexOf('async updateStatus('), service.indexOf('async copy('));
assert(updateStatus.includes("if (status === 'SETTLED') throw new BadRequestException"));

// 6. New orders start as DRAFT or UPCOMING.
assert.deepStrictEqual(mapper.NEW_ORDER_STATUSES, ['DRAFT', 'UPCOMING']);
assert(service.includes('!NEW_ORDER_STATUSES.includes(scopedDto.status)'));

// 7. Seat capacity.
assert.doesNotThrow(() => mapper.assertSeatCapacity({ seatTotal: 20, seatSold: 15, seatHeld: 5 }));
assert.throws(() => mapper.assertSeatCapacity({ seatTotal: 20, seatSold: 18 }, { seatHeld: 3 }), mapper.BadRequestException);
assert.doesNotThrow(() => mapper.assertSeatCapacity({ seatTotal: 20, seatSold: 25, allowOverbooking: true }));
assert.doesNotThrow(() => mapper.assertSeatCapacity({ seatTotal: 0, seatSold: 99 }), 'seatTotal 0 is uncapped');
assert(service.includes('assertSeatCapacity(scopedDto)') && service.includes('assertSeatCapacity(current, scopedDto)'));

// 8. Copying starts a fresh departure.
const copy = mapper.toOrderCopyDto({
  systemCode: 'DH1', name: 'Tour', currency: 'VND', exchangeRate: 1, commission: 0, seatTotal: 20, seatSold: 20, seatHeld: 2,
  operationItems: [{ id: 'op1', status: 'CONFIRMED', bookingCode: 'BK-OLD', quantity: 1, netPrice: 10, vat: 0 }],
});
assert.strictEqual(copy.seatSold, 0);
assert.strictEqual(copy.seatHeld, 0);
assert.strictEqual(copy.operationItems[0].status, undefined);
assert.strictEqual(copy.operationItems[0].bookingCode, undefined);
assert.strictEqual(copy.operationItems[0].id, undefined);

// 9. A paid installment keeps its amount and does not draft a second receipt.
const reminders = read('apps/api/src/modules/payment-reminders/payment-reminders.service.ts');
assert(reminders.includes('current.status === PaymentInstallmentStatus.PAID && dto.amount !== undefined'));
assert(reminders.includes("approvalStatus: { notIn: ['REJECTED', 'CANCELLED'] }") && reminders.includes('existing ?? await this.finance.createReceipt'));

// 10. No garbled messages left in order child sync.
assert(!/[A-Za-z]\?[a-z]{1,3}[ ?]/.test(read('apps/api/src/modules/orders/order-children-sync.ts').replace(/\?\./g, '')), 'garbled Vietnamese message');

// Web form: paid fields read-only and not sent, nested errors, nulls dropped in child rows.
const form = read('apps/web/app/orders/[type]/OrdersClient.tsx');
assert(form.includes("readOnly title=\"Tự cập nhật khi phiếu thu được duyệt\" {...register('paidAmount')}"));
assert(form.includes('const { paidAmount: _paidAmount, paidCost: _paidCost, ...rest } = data;'));
assert.strictEqual((form.match(/withoutNulls\(i\)/g) || []).length, 10, 'every child row drops nulls (8 original collections + budgetItems + profitShares)');
assert(form.includes('firstMessage(errors)'));
assert(!form.includes('.map(cleanRow)'), 'map passes the index as keepNull');

console.log('order flow batch 1 contract: PASS');
