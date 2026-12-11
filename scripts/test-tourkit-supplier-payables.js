'use strict';
const assert = require('node:assert/strict');
const { documentDate, entryForOrderItem, entryForPaymentDebit, key } = require('./backfill-tourkit-supplier-payables');
const order = { id: 'o1', systemCode: 'ORD-1', startDate: new Date('2026-12-20T00:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z'), branch: 'HN', department: 'OPS', operatorOwner: 'staff-1', tours: [{ id: 'tour-1' }] };
const item = { id: 'item-1', supplierId: 'sup-1', amount: 1250000, serviceDate: null, order };
assert.equal(documentDate(item, order), order.startDate);
const orderEntry = entryForOrderItem(item);
assert.equal(orderEntry.sourceType, 'ORDER'); assert.equal(orderEntry.entryType, 'CREDIT'); assert.equal(orderEntry.creditAmount, 1250000); assert.match(orderEntry.description, /tourkit-payable-backfill/);
const paymentEntry = entryForPaymentDebit({ id: 'debit-1', supplierId: 'sup-1', debitAmount: 500000, documentCode: 'PC-1', documentDate: new Date('2026-12-21T00:00:00Z'), description: 'Chi tiền mặt', paymentId: 'pay-1', orderId: null, tourId: null, operationVoucherId: null, branch: 'HN', department: 'OPS', staff: 'staff-2', payment: { voucherCode: 'PC-1' } });
assert.equal(paymentEntry.sourceId, 'debit-1'); assert.equal(paymentEntry.creditAmount, 500000); assert.equal(paymentEntry.paymentId, 'pay-1');
assert.equal(key('FINANCE_PAYMENT', 'debit-1', 'CREDIT'), 'FINANCE_PAYMENT|debit-1|CREDIT');
console.log('tourkit supplier payables pure helpers: ok');

{
  const { immediatePaymentEntries } = require('./backfill-tourkit-supplier-payables');
  const orderEntries = [{ supplierId: 'a', creditAmount: 100 }];
  const debits = [
    { id: 'd1', supplierId: 'a', orderId: null, debitAmount: 100, payment: {} },
    { id: 'd2', supplierId: 'a', orderId: null, debitAmount: 50, payment: {} },
    { id: 'd3', supplierId: 'b', orderId: null, debitAmount: 30, payment: {} },
  ];
  const out = immediatePaymentEntries(orderEntries, debits);
  require('assert').deepStrictEqual(out.map((e) => [e.sourceId, e.creditAmount]), [['d1', 50], ['d3', 30]]);
}
