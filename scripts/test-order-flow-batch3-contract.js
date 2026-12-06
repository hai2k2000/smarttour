const assert = require('assert');
const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');

// 1. A rejected, cancelled or deleted receipt releases its installment.
const links = read('apps/api/src/modules/finance/finance-order-links.ts');
const release = links.slice(links.indexOf('export async function releaseReceiptInstallments'), links.indexOf('export async function applyOrderReceipt'));
assert(release.includes("where: { receiptId, status: 'PAID' }, data: { status: 'WAITING', paidAt: null, receiptId: null }"), 'paid installment goes back to waiting');
assert(release.includes('where: { receiptId }, data: { receiptId: null }'), 'other installments drop the dead link');
const finance = read('apps/api/src/modules/finance/finance.service.ts');
const between = (from, to) => finance.slice(finance.indexOf(from), finance.indexOf(to, finance.indexOf(from)));
assert(between('async deleteReceipt(', 'async approveReceipt(').includes('await releaseReceiptInstallments(tx, id);'), 'delete releases');
assert(between('async cancelReceipt(', 'async createPayment(').includes('await releaseReceiptInstallments(tx, id);'), 'cancel releases');
assert(between('private async changeReceiptStatus(', 'this.audit(').includes('if (status === FinanceApprovalStatus.REJECTED) await releaseReceiptInstallments(tx, id);'), 'reject releases');
assert(!between('async approveReceipt(', 'async rejectReceipt(').includes('releaseReceiptInstallments'), 'approval keeps the link');

// 2. A supplier payment covers one order, even when the orders share a tour.
const operations = read('apps/api/src/modules/operations/operations.service.ts');
const resolver = operations.slice(operations.indexOf('private async resolveFinancePaymentTourId'), operations.indexOf('const orderId = orderIds[0] ?? null;'));
assert(resolver.indexOf('if (orderIds.length > 1)') > 0 && resolver.indexOf('if (orderIds.length > 1)') < resolver.indexOf('const existingTourIds'), 'order check runs before the tour branch');

// 3. No links to soft-deleted orders or tours.
assert(operations.includes('client.tour.findFirst({ where: { id: tourId, deletedAt: null }'));
assert(operations.includes('client.order.findFirst({ where: { id: orderId, deletedAt: null }'));
assert(operations.includes('this.orderScopeWhere({ id: links.orderId, deletedAt: null }, user)'));
assert(operations.includes('this.tourScopeWhere({ id: links.tourId, deletedAt: null }, user)'));
const bookings = read('apps/api/src/modules/bookings/bookings.service.ts');
assert(bookings.includes('client.order.findFirst({ where: branchDepartmentScopeWhere({ id, deletedAt: null }, user)'));
assert(bookings.includes('client.tour.findFirst({ where: branchDepartmentScopeWhere({ id, deletedAt: null }, user)'));

console.log('order flow batch 3 contract: PASS');
