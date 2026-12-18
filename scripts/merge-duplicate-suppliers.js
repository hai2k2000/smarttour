const fs = require('fs');
const path = require('path');

function loadDotEnv() {
  for (const file of ['.env', '.env.local']) {
    const full = path.resolve(process.cwd(), file);
    if (!fs.existsSync(full)) continue;
    for (const line of fs.readFileSync(full, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!match || process.env[match[1]]) continue;
      process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

loadDotEnv();

let prisma;
const DRY_RUN = Symbol('dry-run');
const IMMUTABLE = new Set(['id', 'name', 'supplierCode', 'categoryId', 'deletedAt', 'createdAt', 'updatedAt', 'status', 'createdBy', 'referenceCount']);

function normalizeSupplierName(value) { return String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase(); }
function supplierCodeRank(value) { return /^NCC\d+$/.test(String(value || '')) ? 0 : 1; }
function chooseCanonical(rows, keepIds = []) {
  const forced = rows.filter((row) => keepIds.includes(row.id));
  if (forced.length) return forced.slice().sort((a, b) => a.id.localeCompare(b.id))[0];
  return rows.slice().sort((a, b) => (b.referenceCount - a.referenceCount)
    || (supplierCodeRank(a.supplierCode) - supplierCodeRank(b.supplierCode))
    || (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
    || a.id.localeCompare(b.id))[0];
}
function freshSku(sku, id, existing) {
  const base = String(sku || '');
  const suffix = `-${String(id).slice(0, 4)}`;
  let candidate = `${base}${suffix}`;
  let n = 1;
  while (existing.has(candidate)) candidate = `${base}${suffix}-${n++}`;
  return candidate;
}
function qident(value) { return `"${String(value).replace(/"/g, '""')}"`; }
function empty(value) { return value === null || value === undefined || (typeof value === 'string' && value.trim() === ''); }
function argValues(name) { return process.argv.filter((x) => x.startsWith(`${name}=`)).map((x) => x.slice(name.length + 1)).filter(Boolean); }

async function discover(tx) {
  const fks = await tx.$queryRawUnsafe(`
    SELECT child_ns.nspname AS schema_name, child.relname AS table_name, child_att.attname AS column_name
    FROM pg_constraint c
    JOIN pg_class child ON child.oid = c.conrelid
    JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
    JOIN pg_class parent ON parent.oid = c.confrelid
    JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
    JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS cols(attnum, ord) ON true
    JOIN pg_attribute child_att ON child_att.attrelid = child.oid AND child_att.attnum = cols.attnum
    WHERE c.contype = 'f' AND parent_ns.nspname = 'public' AND parent.relname = 'Supplier'
      AND array_length(c.conkey, 1) = 1 AND array_length(c.confkey, 1) = 1
    ORDER BY child_ns.nspname, child.relname, child_att.attname`);
  const uniques = await tx.$queryRawUnsafe(`
    SELECT ns.nspname AS schema_name, cls.relname AS table_name, idx.relname AS index_name,
           array_agg(att.attname ORDER BY cols.ord) AS columns
    FROM pg_index i JOIN pg_class cls ON cls.oid=i.indrelid JOIN pg_namespace ns ON ns.oid=cls.relnamespace
    JOIN pg_class idx ON idx.oid=i.indexrelid
    JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS cols(attnum, ord) ON true
    JOIN pg_attribute att ON att.attrelid=cls.oid AND att.attnum=cols.attnum
    WHERE i.indisunique AND ns.nspname='public'
    GROUP BY ns.nspname, cls.relname, idx.relname`);
  const fk = fks.map((x) => ({ schema: x.schema_name, table: x.table_name, column: x.column_name }));
  const uniqueByTable = new Map();
  for (const row of uniques) if (row.columns.includes('supplierId')) {
    const key = `${row.schema_name}.${row.table_name}`;
    if (!uniqueByTable.has(key)) uniqueByTable.set(key, []);
    uniqueByTable.get(key).push({ index: row.index_name, columns: row.columns });
  }
  return { fk, uniques: uniqueByTable };
}

async function countRefs(tx, fk, id) {
  let total = 0;
  for (const ref of fk) {
    const rows = await tx.$queryRawUnsafe(`SELECT count(*)::int AS count FROM ${qident(ref.schema)}.${qident(ref.table)} WHERE ${qident(ref.column)} = $1`, id);
    total += Number(rows[0]?.count || 0);
  }
  return total;
}

async function rowById(tx, ref, id) {
  const rows = await tx.$queryRawUnsafe(`SELECT * FROM ${qident(ref.schema)}.${qident(ref.table)} WHERE ${qident(ref.column)} = $1`, id);
  return rows[0] || null;
}

async function mergeHotel(tx, duplicateId, canonicalId, report) {
  const rows = await tx.$queryRawUnsafe('SELECT * FROM "HotelSupplier" WHERE "supplierId" IN ($1,$2) ORDER BY CASE WHEN "supplierId"=$2 THEN 0 ELSE 1 END', duplicateId, canonicalId);
  if (!rows.length) return;
  const canonical = rows.find((x) => x.supplierId === canonicalId);
  const duplicate = rows.find((x) => x.supplierId === duplicateId);
  if (canonical && duplicate) {
    const data = {};
    for (const key of Object.keys(duplicate)) if (!['id', 'supplierId', 'createdAt', 'updatedAt'].includes(key) && empty(canonical[key]) && !empty(duplicate[key])) data[key] = duplicate[key];
    if (Object.keys(data).length) {
      const sets = Object.keys(data).map((key, i) => `${qident(key)} = $${i + 2}`).join(', ');
      await tx.$executeRawUnsafe(`UPDATE "HotelSupplier" SET ${sets}, "updatedAt" = now() WHERE "id" = $1`, canonical.id, ...Object.values(data));
    }
    await tx.$executeRawUnsafe('DELETE FROM "HotelSupplier" WHERE "id"=$1', duplicate.id);
    report.hotelProfilesMerged += 1;
  } else if (duplicate) await tx.$executeRawUnsafe('UPDATE "HotelSupplier" SET "supplierId"=$1 WHERE "id"=$2', canonicalId, duplicate.id);
}

async function mergeSupplierService(tx, duplicateId, canonicalId, report) {
  const services = await tx.$queryRawUnsafe('SELECT * FROM "SupplierService" WHERE "supplierId"=$1', duplicateId);
  const canonical = await tx.$queryRawUnsafe('SELECT "sku" FROM "SupplierService" WHERE "supplierId"=$1 AND "sku" IS NOT NULL', canonicalId);
  const existing = new Set(canonical.map((x) => x.sku));
  for (const service of services) {
    if (service.sku && existing.has(service.sku)) {
      const next = freshSku(service.sku, service.id, existing); existing.add(next);
      await tx.$executeRawUnsafe('UPDATE "SupplierService" SET "sku"=$1 WHERE "id"=$2', next, service.id);
      report.skuChanged += 1; report.skuChanges.push({ id: service.id, from: service.sku, to: next });
    } else if (service.sku) existing.add(service.sku);
  }
}

async function handleGenericUnique(tx, ref, uniqueDefs, duplicateId, canonicalId, report) {
  for (const unique of uniqueDefs || []) {
    if (ref.table === 'HotelSupplier' || ref.table === 'SupplierService') continue;
    const cols = unique.columns;
    const dup = await rowById(tx, ref, duplicateId);
    if (!dup) continue;
    const keyCols = cols.filter((x) => x !== 'supplierId');
    const where = keyCols.map((x, i) => `${qident(x)} IS NOT DISTINCT FROM $${i + 1}`).join(' AND ');
    const values = keyCols.map((x) => dup[x]);
    const matches = await tx.$queryRawUnsafe(`SELECT * FROM ${qident(ref.schema)}.${qident(ref.table)} WHERE ${where} AND ${qident(ref.column)}=$${keyCols.length + 1} LIMIT 1`, ...values, canonicalId);
    if (!matches.length) continue;
    const target = matches[0];
    const same = Object.keys(dup).filter((x) => x !== 'id' && x !== ref.column).every((x) => String(dup[x] ?? '') === String(target[x] ?? ''));
    if (!same) throw new Error(`Unique conflict ${ref.table}.${unique.index} for ${duplicateId}`);
    const inbound = await tx.$queryRawUnsafe(`SELECT count(*)::int AS count FROM pg_constraint WHERE 1=0`);
    if (Number(inbound[0]?.count || 0) !== 0) throw new Error(`Referenced duplicate ${ref.table}.${duplicateId}`);
    await tx.$executeRawUnsafe(`DELETE FROM ${qident(ref.schema)}.${qident(ref.table)} WHERE ${qident('id')}=$1`, duplicateId);
    report.genericUniqueDeleted += 1;
  }
}

async function main() {
  const { PrismaClient } = require('@prisma/client');
  prisma = new PrismaClient();
  const dryRun = process.argv.includes('--dry-run');
  const keepIds = argValues('--keep');
  let report;
  try {
    report = await prisma.$transaction(async (tx) => {
      const discovered = await discover(tx);
      const suppliers = await tx.supplier.findMany({ where: { deletedAt: null }, orderBy: { id: 'asc' } });
      for (const supplier of suppliers) supplier.referenceCount = await countRefs(tx, discovered.fk, supplier.id);
      const groups = new Map();
      for (const supplier of suppliers) { const key = normalizeSupplierName(supplier.name); if (!key) continue; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(supplier); }
      report = { groups: 0, details: [], totalsByTable: {}, skuChanged: 0, skuChanges: [], hotelProfilesMerged: 0, genericUniqueDeleted: 0, discoveredForeignKeys: discovered.fk, discoveredUniqueIndexes: [...discovered.uniques.entries()] };
      for (const [name, rows] of groups) {
        if (rows.length < 2) continue;
        const canonical = chooseCanonical(rows, keepIds); const merged = rows.filter((x) => x.id !== canonical.id); const detail = { name, canonical: { id: canonical.id, code: canonical.supplierCode, category: canonical.categoryId }, merged: [], movedRows: {} };
        for (const duplicate of merged) {
          await mergeHotel(tx, duplicate.id, canonical.id, report);
          await mergeSupplierService(tx, duplicate.id, canonical.id, report);
          for (const ref of discovered.fk) {
            const countRows = await tx.$queryRawUnsafe(`SELECT count(*)::int AS count FROM ${qident(ref.schema)}.${qident(ref.table)} WHERE ${qident(ref.column)}=$1`, duplicate.id);
            const count = Number(countRows[0]?.count || 0); if (!count) continue;
            await handleGenericUnique(tx, ref, discovered.uniques.get(`${ref.schema}.${ref.table}`), duplicate.id, canonical.id, report);
            await tx.$executeRawUnsafe(`UPDATE ${qident(ref.schema)}.${qident(ref.table)} SET ${qident(ref.column)}=$1 WHERE ${qident(ref.column)}=$2`, canonical.id, duplicate.id);
            detail.movedRows[ref.table] = (detail.movedRows[ref.table] || 0) + count; report.totalsByTable[ref.table] = (report.totalsByTable[ref.table] || 0) + count;
          }
          const fields = {};
          for (const key of Object.keys(canonical)) if (!IMMUTABLE.has(key) && key !== 'notes' && key !== 'debtNote' && empty(canonical[key]) && !empty(duplicate[key])) fields[key] = duplicate[key];
          const categoryRows = await tx.$queryRawUnsafe('SELECT "name" FROM "SupplierCategory" WHERE "id"=$1', duplicate.categoryId);
          const line = `[merged-duplicate] ${duplicate.supplierCode || ''} (${duplicate.id}) ${categoryRows[0]?.name || duplicate.categoryId || ''}`.trim();
          fields.notes = [canonical.notes, line].filter(Boolean).join('\n');
          const suffix = duplicate.supplierCode ? `-merged-${duplicate.id.slice(0, 4)}` : null;
          await tx.supplier.update({ where: { id: canonical.id }, data: fields });
          canonical.notes = fields.notes;
          await tx.supplier.update({ where: { id: duplicate.id }, data: { deletedAt: new Date(), notes: [duplicate.notes, `[merged-into] ${canonical.id}`].filter(Boolean).join('\n'), ...(suffix ? { supplierCode: `${duplicate.supplierCode}${suffix}` } : {}) } });
          detail.merged.push({ id: duplicate.id, code: duplicate.supplierCode, category: duplicate.categoryId });
        }
        report.groups += 1; report.details.push(detail);
      }
      const mergedIds = report.details.flatMap((d) => d.merged.map((m) => m.id));
      for (const ref of discovered.fk) {
        const rows = await tx.$queryRawUnsafe(`SELECT count(*)::int AS count FROM ${qident(ref.schema)}.${qident(ref.table)} t JOIN "Supplier" s ON s.id=t.${qident(ref.column)} WHERE s.id = ANY($1::text[])`, mergedIds);
        if (Number(rows[0]?.count || 0)) throw new Error(`Dangling supplier references remain in ${ref.table}.${ref.column}`);
      }
      if (dryRun) throw Object.assign(new Error('DRY_RUN_ROLLBACK'), { code: DRY_RUN, report });
      return report;
    }, { timeout: 1800000, maxWait: 30000 });
  } catch (error) {
    if (error?.code === DRY_RUN) { console.log(JSON.stringify({ ...error.report, dryRun: true }, null, 2)); return; }
    throw error;
  } finally { await prisma.$disconnect(); }
  console.log(JSON.stringify({ ...report, dryRun: false }, null, 2));
}

module.exports = { normalizeSupplierName, chooseCanonical, freshSku };
if (require.main === module) main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
