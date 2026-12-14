const assert = require('node:assert/strict');
const m = require('./import-tourkit-quotes');

assert.equal(m.mapTourKitStatus({ convertedOrderCode: 'ORD-1', status: 106 }), 'CONVERTED');
assert.equal(m.mapTourKitStatus({ status: 106 }), 'DRAFT');
assert.equal(m.mapTourKitStatus({ statusRaw: 1 }), 'APPROVED');
assert.equal(m.mapQuotationStatus({ convertedOrderCode: 'ORD-1', status: 106 }), 'CONVERTED');

const totals = m.calculateTourTotals({
  adultQty: 2, childQty: 1, infantQty: 0,
  profit: 300, commission: 20, discount: 10,
  childPricePercent: 75, infantPricePercent: 20,
  costItems: [
    { costType: 'COMMON', quantity: 2, serviceCount: 1, unitPrice: 100, exchangeRate: 1, vat: 10 },
    { costType: 'HOTEL', quantity: 1, serviceCount: 2, unitPrice: 50, exchangeRate: 1, vat: 0 },
  ],
});
assert.equal(totals.commonCostTotal, 210);
assert.equal(totals.privateCostTotal, 100);
assert.equal(totals.netPrice, 170);
assert.equal(totals.sellingPrice, 480);
assert.equal(totals.childSellingPrice, 360);
assert.equal(m.hasMarker('[tourkit-quote-import] TourKit=123'), true);
assert.equal(m.hasMarker('TourKit=123'), false);
assert.equal(m.validQuoteCode('ABC-123'), true);
assert.equal(m.validQuoteCode(''), false);
console.log('TourKit quotes pure helpers: ok');
