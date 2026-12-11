const assert = require('assert');
const {
  parseNumber,
  parseDate,
  extractSupplierCode,
  mapService,
  mapOrderServices,
  normalizeSupplierName,
  DETAIL_MARKER,
} = require('./import-tourkit-order-details');

assert.strictEqual(parseNumber('3,245,000'), 3245000);
assert.strictEqual(parseNumber('not-a-number'), 0);
assert.strictEqual(parseDate('01/01/0001'), null);
assert.strictEqual(parseDate('2026-12-11').toISOString(), '2026-12-11T12:00:00.000Z');
assert.strictEqual(parseDate('31/02/2026'), null);
assert.strictEqual(extractSupplierCode('Mã NCC: NCC59 Tên NCC: HANOI OPEN TOUR'), 'NCC59');
assert.strictEqual(extractSupplierCode('Downtown Travel'), null);

const mapped = mapService({
  serviceTypeId: '1018',
  provider: 'Mã NCC: NCC59 Tên NCC: Demo',
  name: 'Phòng mẫu',
  description: '2 đêm',
  note: 'ghi chú',
  quantity: '3',
  quantity_night: 2,
  sale_price: '1,590,000',
  price_contact: '1,390,000',
  vatdv: '8',
  phu_thu: '7200',
  total: '9,540,000',
  checkin: '26/12/2026',
  checkout: '28/12/2026',
}, { id: 'supplier-1' });
assert.strictEqual(mapped.sales.amount, 9540000);
assert.strictEqual(mapped.sales.quantity, 3);
assert.strictEqual(mapped.sales.serviceCount, 2);
assert.strictEqual(mapped.operation.netPrice, 1390000);
assert.strictEqual(mapped.operation.amount, 9014400);
assert.strictEqual(mapped.sales.supplierId, 'supplier-1');
assert.ok(mapped.sales.note.includes(DETAIL_MARKER));
assert.ok(!mapped.sales.note.includes('provider='));
assert.strictEqual(mapService({ quantity: 1, sale_price: 1, total: 1 }, { id: 's', category: { name: 'Khách sạn' } }, null).sales.serviceType, 'Khách sạn');

const grouped = mapOrderServices({ services: [{
  groupId: 'g1', groupTotal: 1846800, provider: 'Mã NCC: NCC59 Tên NCC: Demo',
  name: 'Phòng mẫu', quantity: 1, quantity_night: 1, price_contact: 1710000,
  sale_price: 2050000, vatdv: 8, phu_thu: 0, exchangerate: 1,
}], servicesSales: [], totals: { Tong_Thu: 2214000, Tong_Chi: 1846800 } }, { id: 'supplier-1' });
assert.strictEqual(grouped.operationTotal, 1846800);
assert.strictEqual(grouped.salesTotal, 2214000);

const adjusted = mapOrderServices({ services: [{
  groupId: 'g1', groupTotal: 100, provider: 'Mã NCC: NCC59 Tên NCC: Demo',
  name: 'Dịch vụ', quantity: 1, quantity_night: 1, price_contact: 80,
  sale_price: 80, vatdv: 0, phu_thu: 0, exchangerate: 1, total: 80,
}], servicesSales: [], totals: { Tong_Thu: 100, Tong_Chi: 100 } }, { id: 'supplier-1' });
assert.strictEqual(adjusted.adjustments.length, 2);
assert.ok(adjusted.adjustments.every((row) => row.sales || row.operation));

const kept = mapOrderServices({ services: [], servicesSales: [], totals: { Tong_Thu: 500, Tong_Chi: 0 } }, null);
assert.strictEqual(kept.keepSummary, true);
assert.strictEqual(normalizeSupplierName('  Demo  HOTEL '), 'demo hotel');
console.log('tourkit order details pure helpers: ok');
