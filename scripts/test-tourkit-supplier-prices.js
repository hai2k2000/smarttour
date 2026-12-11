const assert = require('node:assert/strict');
const m = require('./import-tourkit-supplier-prices');
const stats = m.emptyStats();
assert.equal(m.parseNumber('1,250,000.50', stats), 1250000.5);
assert.equal(m.parseNumber('12,34', stats), null);
assert.equal(m.parseNumber('abc', stats), null);
assert.equal(m.parseNumber('', stats, 1), 1);
assert.equal(m.parseNumber('-5', stats), null);
assert.equal(m.parseDate('29/02/2024', stats).toISOString(), '2024-02-29T00:00:00.000Z');
assert.equal(m.parseDate('31/02/2024', stats), null);
assert.equal(m.parseDate('2026-12-11junk', stats), null);
assert.equal(m.parseDate('01/01/0001', stats), null);
assert.equal(m.dayType('T\u1ea5t c\u1ea3 c\u00e1c ng\u00e0y', stats), 'ALL_DAYS');
assert.equal(m.dayType('Ng\u00e0y th\u01b0\u1eddng', stats), 'WEEKDAY');
assert.equal(m.dayType('Cu\u1ed1i tu\u1ea7n', stats), 'WEEKEND');
assert.equal(m.dayType('L\u1ec5 t\u1ebft', stats), 'HOLIDAY');
assert.equal(m.dayType('Cao \u0111i\u1ec3m', stats), 'PEAK');
assert.equal(m.dayType('unknown', stats), null);
assert(m.hasMarker(m.marked('Manager')));
assert(!m.hasMarker('tourkit-price-import'));
assert(!m.hasMarker('[tourkit-price-import-extra]'));
assert(m.ownedService({ metadata: { source: m.SOURCE } }));
assert(!m.ownedService({ metadata: { source: 'other' } }));
const providers = [{ id: 'a', supplierCode: 'CODE', name: '  Sample   Hotel ' }, { id: 'b', name: 'duplicate' }, { id: 'c', name: ' DUPLICATE ' }];
assert.equal(m.matchSupplier({ code: 'CODE', name: 'wrong' }, providers).id, 'a');
assert.equal(m.matchSupplier({ name: 'sample hotel' }, providers).id, 'a');
assert.equal(m.matchSupplier({ name: 'duplicate' }, providers), null);
const mapped = m.mapService({ kind: 'ROOM', name: 'Twin', sku: 'R1', quantity: '3', accountingPrice: '10,000', netPrice: '20,000', sellingPrice: '30,000', startDate: '01/12/2026', endDate: '31/12/2026', dayTypeRaw: 'WEEKEND' }, { tourkitId: 1 }, stats);
assert.equal(mapped.netPrice, 20000);
assert.equal(mapped.metadata.source, m.SOURCE);
assert.equal(mapped.dayType, 'WEEKEND');
assert.equal(m.mapService({ kind: 'ROOM', name: 'Twin', quantity: '1.5' }, { tourkitId: 1 }, stats), null);
assert.equal(m.mapService({ kind: 'ROOM', name: 'Twin', startDate: '31/12/2026', endDate: '01/12/2026' }, { tourkitId: 1 }, stats), null);
assert(m.isReferenced({ _count: { orderBudgetItems: 1 } }));
assert(!m.isReferenced({ _count: { allotments: 0 } }));
assert.equal(m.matchSupplier({ name: 'Cafe' }, [{ name: 'Caf\u00e9' }]), null);
assert.equal(m.hasMarker('[tourkit-price-import]suffix'), false);
assert.equal(m.parseNumber('2147483648', stats, 0, { integer: true, max: 2147483647 }), null);
assert.equal(m.mapService({ kind: 'SERVICE', sku: 'S1', netPrice: 'bad' }, { tourkitId: 1 }, stats), null);
assert.equal(m.mapService({ kind: 'EXTRA', sku: 'E1', name: 'Meal', unit: 'person', vatMode: 'INCLUDED' }, { tourkitId: 1 }, stats).metadata.unit, 'person');
assert.equal(m.mapAllotment({ sku: 'R1', qtyIn: 5, qtySold: 2, qtyLeft: 3, cod: 7, netCostPerDay: '1,000', sellingPricePerDay: '2,000' }, stats).allotmentQty, 5);
assert.throws(() => m.validatePayload({ providers: [{ tourkitId: 1, contacts: [], services: [], allotments: [] }, { tourkitId: 1 }] }), /duplicate/);
assert.throws(() => m.validatePayload({ providers: [{ tourkitId: 1 }] }), /array/);
const key1 = m.importKey(mapped, 'ROOM', new Map());
assert.equal(key1, m.importKey({ ...mapped, endDate: new Date('2027-12-31') }, 'ROOM', new Map()));
const occurrences = new Map();
assert.notEqual(m.importKey(mapped, 'ROOM', occurrences), m.importKey(mapped, 'ROOM', occurrences));

// In-memory delegates exercise reconciliation without loading Prisma or opening a DB.
function fixture() {
  const state = { services: [], contacts: [], allotments: [], hotel: { id: 'h1', link: null }, writes: 0, nextId: 0 };
  function delegate(table) {
    return {
      async findMany() { return state[table].map((x) => ({ ...x })); },
      async create({ data }) { state.writes++; const row = { id: `new-${++state.nextId}`, ...data }; state[table].push(row); return row; },
      async update({ where, data }) { state.writes++; const row = state[table].find((x) => x.id === where.id); Object.assign(row, data); return row; },
      async deleteMany({ where }) {
        state.writes++;
        if (table === 'services') for (const relation of m.SERVICE_RELATIONS) assert.deepEqual(where[relation], { none: {} });
        const old = state[table].length;
        state[table] = state[table].filter((x) => Array.isArray(where.id?.in) ? !where.id.in.includes(x.id) : x.id !== where.id);
        return { count: old - state[table].length };
      },
      async findUnique({ where }) {
        const row = state[table].find((x) => x.id === where.id);
        return { ...row, _count: { ...row._count, allotments: state.allotments.filter((a) => a.serviceId === row.id).length }, allotments: state.allotments.filter((a) => a.serviceId === row.id).map((a) => ({ id: a.id })) };
      },
    };
  }
  const tx = {
    async $queryRaw() { return [{ id: 'supplier' }]; },
    supplier: { async findMany() { return [{ id: 'supplier', supplierCode: 'H1', name: 'Example' }]; }, async findUnique() { return { deletedAt: null }; } },
    supplierService: delegate('services'), supplierContact: delegate('contacts'), supplierAllotment: delegate('allotments'),
    hotelSupplier: { async findUnique() { return { ...state.hotel }; }, async updateMany({ data }) { state.writes++; Object.assign(state.hotel, data); return { count: 1 }; } },
  };
  return { state, tx };
}
async function reconciliationTests() {
  const { state, tx } = fixture();
  const p = { tourkitId: 10, code: 'H1', name: 'Example', isHotel: true, quoteLink: 'https://example.invalid/quote',
    contacts: [{ fullName: 'Example Person', position: 'Sales', birthday: '29/02/2024' }],
    services: [{ sku: 'R1', name: 'Twin', kind: 'ROOM', quantity: 3, netPrice: '1,000' }],
    allotments: [{ sku: 'R1', roomName: 'Twin', qtyIn: 5, qtySold: 2 }] };
  state.contacts.push({ id: 'manual-contact', position: 'Sales' });
  state.services.push({ id: 'manual-service', sku: 'OTHER', serviceName: 'Manual', metadata: null });
  state.allotments.push({ id: 'manual-stock', note: 'Manual' });
  let report = await m.importProviders(tx, [p], true);
  assert.equal(state.writes, 0);
  assert.equal(report.created.services, 1);
  assert.equal(report.updated.hotelProfiles, 1);
  report = await m.importProviders(tx, [p], false);
  const serviceId = state.services.find(m.ownedService).id;
  const stockId = state.allotments.find((x) => m.hasMarker(x.note)).id;
  assert.equal(state.allotments.find((x) => x.id === stockId).serviceId, serviceId);
  state.services.find((x) => x.id === serviceId)._count = { orderSalesItems: 1 };
  p.services[0].netPrice = 2000;
  p.services[0].startDate = '01/12/2026';
  report = await m.importProviders(tx, [p], false);
  assert.equal(report.created.services, 0);
  assert.equal(report.updated.services, 1);
  assert.equal(state.services.find((x) => x.id === serviceId).netPrice, 2000);
  assert.equal(state.allotments.find((x) => m.hasMarker(x.note)).id, stockId);
  assert.equal(state.contacts.length, 2);
  assert.equal(state.services.length, 2);
  assert.equal(report.updated.hotelProfiles, 0);
  state.allotments.find((x) => x.id === stockId)._count = { allocations: 1, logs: 1 };
  p.allotments[0].qtyIn = 99;
  report = await m.importProviders(tx, [p], false);
  assert.equal(report.retainedProtectedAllotments, 1);
  assert.equal(state.allotments.find((x) => x.id === stockId).allotmentQty, 5);
  p.services = []; p.allotments = []; p.contacts = [];
  report = await m.importProviders(tx, [p], false);
  assert.equal(report.retainedReferencedServices, 1);
  assert.equal(report.retainedProtectedAllotments, 1);
  assert.equal(state.contacts.length, 1);
  state.services.find((x) => x.id === serviceId)._count = {};
  state.allotments.find((x) => x.id === stockId)._count = {};
  const before = state.writes;
  report = await m.importProviders(tx, [p], true);
  assert.equal(state.writes, before);
  assert.equal(report.deleted.services, 1);
  assert.equal(report.deleted.allotments, 1);
  report = await m.importProviders(tx, [p], false);
  assert.equal(report.deleted.services, 1);
  assert.deepEqual(state.services.map((x) => x.id), ['manual-service']);
  assert.deepEqual(state.allotments.map((x) => x.id), ['manual-stock']);
  const writes = state.writes;
  p.contacts = [{ fullName: 'Example Person', birthday: '31/02/2026' }];
  report = await m.importProviders(tx, [p], false);
  assert.equal(report.skippedInvalidProviders, 1);
  assert.equal(report.invalidDateRows, 1);
  assert.equal(state.writes, writes);
  report = await m.importProviders(tx, Array.from({ length: 35 }, (_, i) => ({ ...p, code: `missing-${i}`, name: 'missing' })), true);
  assert.equal(report.unmatched, 35);
  assert.equal(report.unmatchedSamples.length, 30);
  for (const relation of m.SERVICE_RELATIONS) assert(m.isReferenced({ _count: { [relation]: 1 } }));
  console.log('TourKit supplier prices: pure mapping and reconciliation fixtures passed');
}
reconciliationTests().catch((error) => { console.error(error); process.exitCode = 1; });

{
  const { isUsefulService } = require('./import-tourkit-supplier-prices');
  const assert = require('assert');
  assert.strictEqual(isUsefulService({ sku: '1', name: '', netPrice: 0, sellingPrice: 0 }), false);
  assert.strictEqual(isUsefulService({ sku: '1', name: '', netPrice: '1,700,000' }), true);
  assert.strictEqual(isUsefulService({ sku: '1', name: 'Twin', netPrice: 0 }), true);
}

{
  const { mergeProvidersBySupplier } = require('./import-tourkit-supplier-prices');
  const P = (id) => ({ tourkitId: id, contacts: [], services: [{ sku: String(id) }], allotments: [] });
  const out = mergeProvidersBySupplier([{ provider: P(1), supplier: { id: 'a' } }, { provider: P(2), supplier: { id: 'a' } }, { provider: P(3), supplier: null }]);
  require('assert').deepStrictEqual(out.map((m) => m.provider.services.length), [2, 1]);
}
