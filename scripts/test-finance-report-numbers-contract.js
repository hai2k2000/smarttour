const assert = require('assert');
const fs = require('fs');

const source = fs.readFileSync('apps/api/src/modules/reports/reports.service.ts', 'utf8');
const between = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

const orderRows = between('private financeOrderRows(', 'private cashflowByMonth(');
assert(orderRows.includes('receipt.reversalOfId'), 'receipt order loop skips reversal receipts');
assert(orderRows.includes('payment.reversalOfId'), 'payment order loop skips reversal payments');
assert(source.includes('reversalOfId: true'), 'receipt and payment selects include reversalOfId');
assert(source.indexOf('reversalOfId: true') !== source.lastIndexOf('reversalOfId: true'), 'both finance select constants include reversalOfId');

const summary = between('private financeReportSummary(', 'private async financeFull(');
assert(summary.includes('paidAmount: financeSummary.netReceipt'), 'summary paidAmount uses netReceipt');
assert(summary.includes('paidCost: financeSummary.netPayment'), 'summary paidCost uses netPayment');
assert(summary.includes('remainingRevenue: Math.max(orderSummary.totalRevenue - financeSummary.netReceipt, 0)'), 'summary remaining revenue uses netReceipt');
assert(summary.includes('remainingCost: Math.max(orderSummary.totalCost - financeSummary.netPayment, 0)'), 'summary remaining cost uses netPayment');

const financeSummary = between('private async financeSummaryFromDb(', 'private async financeCashflowByMonthFromDb(');
assert(financeSummary.includes("sourceType === 'RECEIPT_REVERSAL'"), 'netReceipt subtracts receipt reversals');

const cashflowWhere = between('private financeCashflowWhere(', 'private async financeSummaryFromDb(');
assert(cashflowWhere.includes("receipt: { is: { orders: { some:"), 'cashflow order filter matches receipt order lines');
assert(cashflowWhere.includes('AND: [{ OR:'), 'cashflow order filter is wrapped in AND');

const paymentWhere = between('private financePaymentWhere(', 'private async financeCashflowRows(');
assert(paymentWhere.includes('...(orderFilter ? { order: { is: orderFilter } } : {}),'), 'payment order filter remains plain order relation');

const orderWhere = between('private orderWhere(', 'private tourWhere(');
assert(orderWhere.includes('status: { not: OrderStatus.CANCELLED }'), 'orderWhere excludes cancelled orders by default');

console.log('finance report numbers contract: PASS');
