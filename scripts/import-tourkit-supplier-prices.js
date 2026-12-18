#!/usr/bin/env node
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const SOURCE = 'tourkit-price-import';
const MARKER = `[${SOURCE}]`;
const SERVICE_RELATIONS = ['allotments', 'quoteComboItems', 'quotationItems', 'orderSalesItems', 'orderOperationItems', 'orderBudgetItems', 'tourServices', 'operationServices', 'fitOperationServices', 'allotmentLocks'];
let prisma;
const text = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const normalizeName = (v) => text(v).toLowerCase();
const plain = (v) => normalizeName(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd');
const absent = (v) => v == null || ['', '-', '\u2013', '\u2014'].includes(text(v));
function fail(message) { const e = new Error(message); e.safe = true; throw e; }
function emptyStats() { return { invalidDates: 0, invalidNumbers: 0, invalidDayTypes: 0, invalidRows: 0, invalidDateRows: 0, invalidNumberRows: 0 }; }
function parseNumber(value, stats, fallback = 0, { integer = false, max = 999999999999 } = {}) {
  if (absent(value)) return fallback;
  const s = text(value);
  const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s);
  const n = valid ? Number(s.replace(/,/g, '')) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > max || (integer && !Number.isInteger(n))) {
    if (stats) stats.invalidNumbers += 1;
    return null;
  }
  return n;
}
function parseDate(value, stats) {
  if (absent(value) || ['01/01/0001', '0001-01-01'].includes(text(value))) return null;
  const s = text(value);
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) m = [m[0], m[3], m[2], m[1]];
  else m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : null;
  if (!m || +m[1] < 100 || d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) {
    if (stats) stats.invalidDates += 1;
    return null;
  }
  return d;
}
function dayType(value, stats) {
  if (absent(value)) return 'ALL_DAYS';
  const values = {
    all_days: 'ALL_DAYS', 'all days': 'ALL_DAYS', 'tat ca cac ngay': 'ALL_DAYS', 'tat ca': 'ALL_DAYS',
    weekday: 'WEEKDAY', 'ngay thuong': 'WEEKDAY', 'trong tuan': 'WEEKDAY',
    weekend: 'WEEKEND', 'cuoi tuan': 'WEEKEND',
    holiday: 'HOLIDAY', 'ngay le': 'HOLIDAY', 'le tet': 'HOLIDAY', 'le/tet': 'HOLIDAY',
    peak: 'PEAK', 'cao diem': 'PEAK',
  };
  const result = values[plain(value)];
  if (!result && stats) stats.invalidDayTypes += 1;
  return result || null;
}
function hasMarker(value) { return /(?:^|\s|\|)\[tourkit-price-import\](?=$|\s|\|)/.test(text(value)); }
function marked(value) { return `${MARKER}${text(value) ? ` | ${text(value)}` : ''}`; }
function ownedService(row) { return row?.metadata?.source === SOURCE; }
function isReferenced(row) { return Object.values(row?._count || {}).some((n) => n > 0); }
function matchSupplier(provider, suppliers) {
  const code = text(provider.code);
  if (code) {
    const byCode = suppliers.find((s) => s.supplierCode === code);
    if (byCode) return byCode;
  }
  const name = normalizeName(provider.name);
  const matches = name ? suppliers.filter((s) => normalizeName(s.name) === name) : [];
  return matches.length === 1 ? matches[0] : null;
}
function dateRange(row, stats) {
  const startDate = parseDate(row.startDate, stats), endDate = parseDate(row.endDate, stats);
  if (startDate && endDate && startDate > endDate) stats.invalidDates += 1;
  return { startDate, endDate, dayType: dayType(row.dayTypeRaw, stats) };
}
function checkedRow(stats, build) {
  const before = { ...stats };
  const result = build();
  const dateBad = stats.invalidDates > before.invalidDates, numberBad = stats.invalidNumbers > before.invalidNumbers;
  if (dateBad) stats.invalidDateRows += 1;
  if (numberBad) stats.invalidNumberRows += 1;
  if (dateBad || numberBad || stats.invalidDayTypes > before.invalidDayTypes || !result) { stats.invalidRows += 1; return null; }
  return result;
}
// TourKit keeps blank SKU-only rows (no name, all prices 0); they only clutter room pickers.
function isUsefulService(row) {
  return Boolean(text(row.name)) || [row.accountingPrice, row.netPrice, row.sellingPrice].some((v) => Number(String(v ?? 0).replace(/,/g, '')) > 0);
}
// Merged duplicate Suppliers can match several TourKit providers: import their rows together under the one Supplier.
function mergeProvidersBySupplier(matches) {
  const out = [], bySupplier = new Map();
  for (const m of matches) {
    if (!m.supplier) { out.push(m); continue; }
    const hit = bySupplier.get(m.supplier.id);
    if (!hit) { const copy = { supplier: m.supplier, provider: { ...m.provider, contacts: [...m.provider.contacts], services: [...m.provider.services], allotments: [...m.provider.allotments] } }; bySupplier.set(m.supplier.id, copy); out.push(copy); continue; }
    hit.provider.contacts.push(...m.provider.contacts); hit.provider.services.push(...m.provider.services); hit.provider.allotments.push(...m.provider.allotments);
    hit.provider.quoteLink = hit.provider.quoteLink || m.provider.quoteLink; hit.provider.conditions = hit.provider.conditions || m.provider.conditions;
  }
  return out;
}
function mapService(row, provider, stats) {
  return checkedRow(stats, () => {
    if (!['ROOM', 'EXTRA', 'SERVICE'].includes(row.kind) || (!text(row.name) && !text(row.sku))) return null;
    return {
      sku: text(row.sku) || null, serviceName: text(row.name) || `TourKit service ${text(row.sku)}`, ...dateRange(row, stats),
      quantity: parseNumber(row.quantity, stats, 1, { integer: true, max: 2147483647 }),
      accountingPrice: parseNumber(row.accountingPrice, stats), netPrice: parseNumber(row.netPrice, stats), sellingPrice: parseNumber(row.sellingPrice, stats),
      description: text(row.description) || null, note: text(row.note) || null,
      metadata: { source: SOURCE, kind: row.kind, tourkitProviderId: provider.tourkitId,
        rate: parseNumber(row.rate, stats), unit: text(row.unit) || null, vatMode: text(row.vatMode) || null,
        serviceType: text(row.serviceType) || null, dayTypeRaw: text(row.dayTypeRaw) || null },
    };
  });
}
function mapContact(row, stats) {
  return checkedRow(stats, () => ({ fullName: text(row.fullName), position: marked(row.position),
    birthday: parseDate(row.birthday, stats), phone: text(row.phone) || null, email: text(row.email) || null }));
}
function mapAllotment(row, stats) {
  return checkedRow(stats, () => {
    if (!text(row.roomName) && !text(row.sku)) return null;
    // COD and remaining quantity have no confirmed equivalent; preserve them in the note.
    const note = [text(row.note), `TourKit COD: ${text(row.cod) || '-'}`, `TourKit qtyLeft: ${text(row.qtyLeft) || '-'}`].filter(Boolean).join(' | ');
    return { sku: text(row.sku) || null, serviceName: text(row.roomName) || `TourKit allotment ${text(row.sku)}`,
      ...dateRange(row, stats), allotmentQty: parseNumber(row.qtyIn, stats, 0, { integer: true, max: 2147483647 }),
      bookedQty: parseNumber(row.qtySold, stats, 0, { integer: true, max: 2147483647 }),
      netCostPerDay: parseNumber(row.netCostPerDay, stats), sellingPricePerDay: parseNumber(row.sellingPricePerDay, stats), note };
  });
}
function baseKey(row, kind) { return JSON.stringify([row.sku || '', row.serviceName, kind]); }
function importKey(row, kind, occurrences) {
  // Preserve IDs when prices/dates change; distinguish repeated source keys by occurrence.
  const key = baseKey(row, kind);
  const index = occurrences.get(key) || 0;
  occurrences.set(key, index + 1);
  return createHash('sha256').update(`${key}:${index}`).digest('hex');
}
function validatePayload(payload) {
  if (!Array.isArray(payload.providers) || !payload.providers.length) fail('Input must contain a nonempty providers array');
  const ids = new Set();
  for (const p of payload.providers) {
    if (!p || p.tourkitId == null || ids.has(String(p.tourkitId))) fail('Missing or duplicate tourkitId');
    ids.add(String(p.tourkitId));
    for (const field of ['contacts', 'services', 'allotments']) {
      if (!Array.isArray(p[field]) || p[field].some((r) => !r || typeof r !== 'object' || Array.isArray(r))) fail(`Invalid ${field} array`);
    }
  }
  return payload.providers;
}
function emptyReport() {
  const tables = () => ({ contacts: 0, services: 0, allotments: 0, hotelProfiles: 0 });
  return { matched: 0, unmatched: 0, unmatchedSamples: [], skippedInvalidProviders: 0,
    created: tables(), updated: tables(), deleted: tables(), retainedReferencedServices: 0, retainedProtectedAllotments: 0,
    ambiguousServiceLinks: 0, missingServiceNames: 0, missingAllotmentNames: 0, conditionsNotImported: 0,
    serviceKinds: { ROOM: 0, EXTRA: 0, SERVICE: 0 }, ...emptyStats() };
}
async function importProviders(tx, providers, dryRun) {
  const report = emptyReport();
  const suppliers = await tx.supplier.findMany({ where: { deletedAt: null }, select: { id: true, supplierCode: true, name: true } });
  const matches = mergeProvidersBySupplier(providers.map((provider) => ({ provider, supplier: matchSupplier(provider, suppliers) })));
  for (const { provider, supplier } of matches) {
    if (!supplier) {
      report.unmatched += 1;
      if (report.unmatchedSamples.length < 30) report.unmatchedSamples.push({ tourkitId: provider.tourkitId, code: provider.code || null, name: provider.name || null });
      continue;
    }
    report.matched += 1;
    const beforeInvalid = report.invalidRows;
    const services = provider.services.filter(isUsefulService).map((row) => mapService(row, provider, report)).filter(Boolean);
    const contacts = provider.contacts.filter((c) => text(c.fullName)).map((row) => mapContact(row, report)).filter(Boolean);
    const allotments = provider.allotments.map((row) => mapAllotment(row, report)).filter(Boolean);
    if (report.invalidRows !== beforeInvalid) { report.skippedInvalidProviders += 1; continue; }
    report.missingAllotmentNames += provider.allotments.filter((r) => !text(r.roomName)).length;
    report.missingServiceNames += provider.services.filter((r) => !text(r.name)).length;
    report.conditionsNotImported += Number(Boolean(text(provider.conditions)));
    // Match the API's parent lock so deletes/edits cannot race this reconciliation.
    await tx.$queryRaw`SELECT "id" FROM "Supplier" WHERE "id" = ${supplier.id} AND "deletedAt" IS NULL FOR UPDATE`;
    const current = await tx.supplier.findUnique({ where: { id: supplier.id }, select: { deletedAt: true } });
    if (!current || current.deletedAt) fail('Supplier changed during import; rerun');
    const existingServices = await tx.supplierService.findMany({ where: { supplierId: supplier.id, deletedAt: null } });
    const usedServices = new Set(), occurrence = new Map();
    const liveServices = existingServices.filter((r) => !ownedService(r));
    for (const data of services) {
      const key = importKey(data, data.metadata.kind, occurrence);
      data.metadata.importKey = key;
      data.metadata.identity = [supplier.id, data.sku, data.serviceName, data.metadata.kind];
      const existing = existingServices.find((r) => ownedService(r) && r.metadata.importKey === key && !usedServices.has(r.id));
      report.serviceKinds[data.metadata.kind] += 1;
      if (existing) {
        usedServices.add(existing.id); report.updated.services += 1;
        if (!dryRun) await tx.supplierService.update({ where: { id: existing.id }, data });
        liveServices.push({ ...existing, ...data });
      } else {
        report.created.services += 1;
        const created = dryRun ? { id: `dry-${key}`, ...data, status: 'ACTIVE' } : await tx.supplierService.create({ data: { supplierId: supplier.id, ...data, status: 'ACTIVE' } });
        usedServices.add(created.id); liveServices.push(created);
      }
    }
    const existingAllotments = await tx.supplierAllotment.findMany({ where: { supplierId: supplier.id }, include: { _count: { select: { allocations: true, logs: true } } } });
    const usedAllotments = new Set(), allotmentOccurrence = new Map(), deletedAllotments = new Set();
    for (const data of allotments) {
      const key = importKey(data, 'ALLOTMENT', allotmentOccurrence);
      const prefix = `${MARKER} key=${key}`;
      const existing = existingAllotments.find((r) => text(r.note) === prefix || text(r.note).startsWith(`${prefix} | `));
      data.note = `${prefix} | ${data.note}`;
      const candidates = data.sku ? liveServices.filter((s) => s.sku === data.sku) : [];
      data.serviceId = candidates.length === 1 ? candidates[0].id : null;
      if (candidates.length > 1) report.ambiguousServiceLinks += 1;
      if (existing) {
        usedAllotments.add(existing.id);
        // Allocation/log history and local locks are operational state, never reset by a scrape.
        if (isReferenced(existing) || existing.lockedQty || existing.quantityLock) { report.retainedProtectedAllotments += 1; continue; }
        report.updated.allotments += 1;
        if (!dryRun) await tx.supplierAllotment.update({ where: { id: existing.id }, data });
      } else {
        report.created.allotments += 1;
        if (!dryRun) await tx.supplierAllotment.create({ data: { supplierId: supplier.id, ...data, status: 'ACTIVE' } });
      }
    }
    for (const row of existingAllotments) {
      if (!hasMarker(row.note) || usedAllotments.has(row.id)) continue;
      if (isReferenced(row) || row.lockedQty || row.quantityLock) { report.retainedProtectedAllotments += 1; continue; }
      if (!dryRun) {
        const removed = await tx.supplierAllotment.deleteMany({ where: { id: row.id, allocations: { none: {} }, logs: { none: {} }, lockedQty: 0, quantityLock: 0 } });
        if (!removed.count) { report.retainedProtectedAllotments += 1; continue; }
      }
      report.deleted.allotments += 1; deletedAllotments.add(row.id);
    }
    for (const row of existingServices) {
      if (!ownedService(row) || usedServices.has(row.id)) continue;
      const checked = await tx.supplierService.findUnique({ where: { id: row.id }, include: { _count: { select: Object.fromEntries(SERVICE_RELATIONS.map((r) => [r, true])) }, allotments: { select: { id: true } } } });
      if (dryRun) checked._count.allotments -= checked.allotments.filter((a) => deletedAllotments.has(a.id)).length;
      if (isReferenced(checked)) { report.retainedReferencedServices += 1; continue; }
      if (!dryRun) {
        const removed = await tx.supplierService.deleteMany({ where: { id: row.id, metadata: { path: ['source'], equals: SOURCE }, ...Object.fromEntries(SERVICE_RELATIONS.map((r) => [r, { none: {} }])) } });
        if (!removed.count) { report.retainedReferencedServices += 1; continue; }
      }
      report.deleted.services += 1;
    }
    const oldContacts = (await tx.supplierContact.findMany({ where: { supplierId: supplier.id, position: { contains: MARKER } }, select: { id: true, position: true } })).filter((c) => hasMarker(c.position));
    report.deleted.contacts += oldContacts.length; report.created.contacts += contacts.length;
    if (!dryRun) {
      if (oldContacts.length) await tx.supplierContact.deleteMany({ where: { id: { in: oldContacts.map((c) => c.id) } } });
      for (const data of contacts) await tx.supplierContact.create({ data: { supplierId: supplier.id, ...data } });
    }
    if (provider.isHotel && text(provider.quoteLink)) {
      const hotel = await tx.hotelSupplier.findUnique({ where: { supplierId: supplier.id }, select: { id: true, link: true } });
      if (hotel && !text(hotel.link)) {
        if (dryRun) report.updated.hotelProfiles += 1;
        else {
          const result = await tx.hotelSupplier.updateMany({ where: { id: hotel.id, link: hotel.link }, data: { link: text(provider.quoteLink) } });
          report.updated.hotelProfiles += result.count;
        }
      }
    }
  }
  return report;
}
async function main() {
  const args = process.argv.slice(2);
  const file = args.find((v) => v.startsWith('--file='))?.slice(7);
  if (!file || args.some((v) => v !== '--dry-run' && !v.startsWith('--file='))) fail('Usage: node scripts/import-tourkit-supplier-prices.js --file=providers-structured.json [--dry-run]');
  let payload;
  try { payload = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8').replace(/^\uFEFF/, '')); }
  catch { fail('Cannot read provider JSON input'); }
  const providers = validatePayload(payload), dryRun = args.includes('--dry-run');
  const { PrismaClient } = require('@prisma/client');
  prisma = new PrismaClient();
  const result = await prisma.$transaction((tx) => importProviders(tx, providers, dryRun), { timeout: 600000, isolationLevel: 'Serializable' });
  console.log(JSON.stringify({ ...result, dryRun }, null, 2));
}
module.exports = { mergeProvidersBySupplier, isUsefulService, SOURCE, MARKER, SERVICE_RELATIONS, emptyStats, parseNumber, parseDate, dayType, hasMarker, marked, ownedService, isReferenced, matchSupplier, mapService, mapAllotment, importKey, validatePayload, importProviders };
if (require.main === module) main().catch((e) => {
  // Prisma errors can embed contact data in query arguments. Never print them verbatim.
  console.error(e.safe ? e.message : `Import failed; transaction rolled back (${e.code || e.name || 'error'}).`);
  process.exitCode = 1;
}).finally(() => prisma?.$disconnect());
