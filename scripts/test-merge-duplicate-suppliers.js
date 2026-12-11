const assert = require('node:assert/strict');
const { normalizeSupplierName, chooseCanonical, freshSku } = require('./merge-duplicate-suppliers');

assert.equal(normalizeSupplierName('  Hồ   Đá Cổ  '), 'hồ đá cổ');
assert.equal(normalizeSupplierName('HỒ ĐÁ CỔ'), 'hồ đá cổ');
const rows = [
  { id: 'late', referenceCount: 4, supplierCode: 'ABC', createdAt: '2020-01-01' },
  { id: 'ncc', referenceCount: 4, supplierCode: 'NCC12', createdAt: '2022-01-01' },
  { id: 'early', referenceCount: 4, supplierCode: 'NCC11', createdAt: '2021-01-01' },
];
assert.equal(chooseCanonical(rows).id, 'early');
assert.equal(chooseCanonical(rows, ['late']).id, 'late');
assert.equal(chooseCanonical(rows, ['late', 'ncc']).id, 'late');
assert.equal(freshSku('ROOM', 'abcd9999', new Set()), 'ROOM-abcd');
assert.equal(freshSku('ROOM', 'abcd9999', new Set(['ROOM-abcd'])), 'ROOM-abcd-1');
console.log('merge duplicate suppliers pure helpers: ok');
