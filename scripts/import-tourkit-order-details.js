const fs = require('fs');
const path = require('path');
let prisma;
const OLD_MARKER = 'TOURKIT_ORDER_IMPORT_2026_06_16';
const BOOKING_MARKER = 'TOURKIT_BOOKING_IMPORT_2026_06_16'; // dòng tổng của import-tourkit-bookings.js, thay bằng dòng chi tiết
const DETAIL_MARKER = '[tourkit-detail-import]';

function arg(name) {
  const prefix = `${name}=`;
  const found = process.argv.find((item) => item.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}
function text(value) { return String(value ?? '').replace(/\s+/g, ' ').trim(); }
function parseNumber(value, stats) {
  if (value === null || value === undefined || text(value) === '') return 0;
  const parsed = Number(String(value).replace(/,/g, '').trim());
  if (!Number.isFinite(parsed)) { if (stats) stats.invalidNumbers += 1; return 0; }
  return parsed;
}
function utcNoonDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day, 12));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}
function parseDate(value, stats) {
  const source = text(value);
  if (!source || source === '01/01/0001' || source === '0001-01-01') return null;
  let match = source.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/);
  if (match) { const date = utcNoonDate(+match[3], +match[2], +match[1]); if (!date && stats) stats.invalidDates += 1; return date; }
  match = source.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})/);
  if (match) { const date = utcNoonDate(+match[1], +match[2], +match[3]); if (!date && stats) stats.invalidDates += 1; return date; }
  if (stats) stats.invalidDates += 1;
  return null;
}
function extractSupplierCode(value) {
  const match = text(value).match(/Mã NCC:\s*([^\s]+)/i);
  return match ? match[1] : null;
}
function normalizeSupplierName(value) { return text(value).toLowerCase().replace(/\s+/g, ' '); }
function extractSupplierName(value) {
  const match = text(value).match(/T(?:Ãªn|ên) NCC:\s*(.+)$/i);
  return match ? text(match[1]) : null;
}
function markerNote(value) { return [text(value), DETAIL_MARKER].filter(Boolean).join(' | '); }
function mapService(row, supplier, stats) {
  const quantity = parseNumber(row.quantity, stats);
  const serviceCount = parseNumber(row.quantity_night, stats) || 1;
  const salePrice = parseNumber(row.sale_price, stats);
  const netPrice = parseNumber(row.price_contact, stats);
  const vat = parseNumber(row.vatdv, stats);
  const amount = parseNumber(row.total, stats) || salePrice * quantity * serviceCount * (1 + vat / 100);
  const extraAmount = parseNumber(row.phu_thu, stats);
  const netAmount = Math.round((netPrice * quantity * serviceCount * (1 + vat / 100) + extraAmount) * 100) / 100;
  const date = parseDate(row.checkin, stats);
  parseDate(row.checkout, stats);
  const note = markerNote([text(row.description), text(row.note), extraAmount ? `Phụ thu ${extraAmount}` : ''].filter(Boolean).join(' | '));
  const serviceType = supplier?.category?.name || null; // mã serivce_id của TourKit vô nghĩa với người dùng
  return {
    sales: { serviceType, supplierId: supplier?.id || null, description: text(row.name || row.description) || null, quantity, serviceCount, unitPrice: salePrice, vat: parseNumber(row.vatdv, stats), amount, note },
    operation: { serviceType, supplierId: supplier?.id || null, bookingCode: text(row.groupId) || null, serviceDate: date, quantity: quantity * serviceCount, netPrice, vat, amount: netAmount, status: 'WAITING', note },
  };
}

function mapOrderServices(row, supplier, stats) {
  const services = Array.isArray(row.services) ? row.services : [];
  const servicesSales = Array.isArray(row.servicesSales) ? row.servicesSales : [];
  const expectedRevenue = parseNumber(row.totals?.Tong_Thu, stats);
  const sum = (items) => items.reduce((total, item) => total + parseNumber(item.total, stats), 0);
  const salesSource = Math.abs(sum(services) - expectedRevenue) <= Math.abs(sum(servicesSales) - expectedRevenue) ? services : servicesSales;
  if (!services.length && !servicesSales.length) return { items: [], adjustments: [], keepSummary: true, salesTotal: 0, operationTotal: 0 };
  const items = (services.length ? services : salesSource).map((service) => mapService(service, supplier, stats));
  if (salesSource !== services) {
    const salesItems = salesSource.map((service) => mapService(service, supplier, stats));
    items.forEach((item, index) => { if (salesItems[index]) item.sales = salesItems[index].sales; });
  }
  const salesTotal = items.reduce((total, item) => total + item.sales.amount, 0);
  const operationTotal = items.reduce((total, item) => total + item.operation.amount, 0);
  const expectedCost = parseNumber(row.totals?.Tong_Chi, stats);
  const adjustments = [];
  if (Math.abs(salesTotal - expectedRevenue) > 1) adjustments.push({ sales: { serviceType: 'Điều chỉnh', description: 'Điều chỉnh chênh lệch TourKit', quantity: 1, serviceCount: 1, unitPrice: expectedRevenue - salesTotal, vat: 0, amount: expectedRevenue - salesTotal, note: markerNote('Điều chỉnh chênh lệch TourKit') } });
  if (Math.abs(operationTotal - expectedCost) > 1) adjustments.push({ operation: { serviceType: 'Điều chỉnh', bookingCode: null, quantity: 1, netPrice: expectedCost - operationTotal, vat: 0, amount: expectedCost - operationTotal, status: 'WAITING', note: markerNote('Điều chỉnh chênh lệch TourKit') } });
  return { items, adjustments, keepSummary: false, salesTotal, operationTotal };
}

function emptyStats() { return { invalidDates: 0, invalidNumbers: 0, missingSuppliers: 0, mismatches: [], mismatchCount: 0 }; }
function markerWhere(orderId, field, marker) { return { orderId, [field]: { contains: marker } }; }

async function main() {
  const { PrismaClient } = require('@prisma/client');
  prisma = new PrismaClient();
  const file = arg('--file') || process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  if (!file) throw new Error('Cần truyền --file=/path/to/order-details-structured.json');
  const payload = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  const rows = Array.isArray(payload.orders) ? payload.orders : [];
  const stats = emptyStats();
  const result = await prisma.$transaction(async (tx) => {
    const codes = rows.map((row) => text(row.code)).filter(Boolean);
    const orders = await tx.order.findMany({ where: { systemCode: { in: codes }, deletedAt: null }, select: { id: true, systemCode: true, paidAmount: true } });
    const byCode = new Map(orders.map((order) => [order.systemCode, order]));
    const report = { matchedOrders: 0, unmatchedOrders: rows.filter((row) => !byCode.has(text(row.code))).map((row) => ({ code: text(row.code), id: row.id })), deleted: {}, created: {}, missingSuppliers: 0, missingSupplierSamples: [], invalidDates: 0, invalidNumbers: 0, mismatches: [], mismatchCount: 0, adjustmentLines: 0, adjustmentSamples: [], keptSummaryOrders: [] };
    const supplierCache = new Map();
    const findSupplier = async (provider) => {
      const code = extractSupplierCode(provider);
      const name = normalizeSupplierName(extractSupplierName(provider));
      const key = `${code || ''}|${name || ''}`;
      if (supplierCache.has(key)) return supplierCache.get(key);
      let supplier = code ? await tx.supplier.findFirst({ where: { supplierCode: code, deletedAt: null }, select: { id: true, name: true, category: { select: { name: true } } } }) : null;
      if (!supplier && name) {
        const candidates = await tx.supplier.findMany({ where: { deletedAt: null }, select: { id: true, name: true, category: { select: { name: true } } } });
        supplier = candidates.find((item) => normalizeSupplierName(item.name) === name) || null;
      }
      supplierCache.set(key, supplier);
      return supplier;
    };
    const bump = (name, value) => { report[name] = (report[name] || 0) + value; };
    for (const row of rows) {
      const order = byCode.get(text(row.code));
      if (!order) continue;
      report.matchedOrders += 1;
      const services = Array.isArray(row.services) ? row.services : [];
      const mapped = [];
      for (const service of services) {
        const supplier = await findSupplier(service.provider);
        if (!supplier) { report.missingSuppliers += 1; if (report.missingSupplierSamples.length < 30) report.missingSupplierSamples.push({ code: extractSupplierCode(service.provider), provider: text(service.provider) }); }
        mapped.push(mapService(service, supplier, stats));
      }
      const revenue = mapped.reduce((sum, item) => sum + item.sales.amount, 0);
      const cost = mapped.reduce((sum, item) => sum + item.operation.amount, 0);
      const expectedRevenue = parseNumber(row.totals?.Tong_Thu, stats);
      const expectedCost = parseNumber(row.totals?.Tong_Chi, stats);
      const grouped = mapOrderServices(row, null, stats);
      const finalRevenue = grouped.keepSummary ? expectedRevenue : grouped.salesTotal + grouped.adjustments.filter((item) => item.sales).reduce((sum, item) => sum + item.sales.amount, 0);
      const finalCost = grouped.keepSummary ? expectedCost : grouped.operationTotal + grouped.adjustments.filter((item) => item.operation).reduce((sum, item) => sum + item.operation.amount, 0);
      if (Math.abs(finalRevenue - expectedRevenue) > 1 || Math.abs(finalCost - expectedCost) > 1) {
        report.mismatchCount += 1;
        if (report.mismatches.length < 20) report.mismatches.push({ code: row.code, revenue: finalRevenue, expectedRevenue, cost: finalCost, expectedCost });
      }
      if (grouped.keepSummary) { report.keptSummaryOrders.push(text(row.code)); report.created.keptSummaryOrders = (report.created.keptSummaryOrders || 0) + 1; continue; }
      const deletes = [
        ['salesItems', tx.orderSalesItem, { OR: [markerWhere(order.id, 'note', OLD_MARKER), markerWhere(order.id, 'note', BOOKING_MARKER), markerWhere(order.id, 'note', DETAIL_MARKER)] }],
        ['operationItems', tx.orderOperationItem, { OR: [markerWhere(order.id, 'note', OLD_MARKER), markerWhere(order.id, 'note', BOOKING_MARKER), markerWhere(order.id, 'note', DETAIL_MARKER)] }],
        ['members', tx.orderMember, markerWhere(order.id, 'note', DETAIL_MARKER)],
        ['itineraries', tx.orderItinerary, markerWhere(order.id, 'note', DETAIL_MARKER)],
        ['paymentInstallments', tx.orderPaymentInstallment, markerWhere(order.id, 'note', DETAIL_MARKER)],
        ['terms', tx.orderTerm, markerWhere(order.id, 'notes', DETAIL_MARKER)],
      ];
      for (const [name, delegate, where] of deletes) {
        const count = (await delegate.count({ where })); report.deleted[name] = (report.deleted[name] || 0) + count;
        if (!dryRun) await delegate.deleteMany({ where });
      }
      const add = (name, count) => { report.created[name] = (report.created[name] || 0) + count; };
      const allMapped = grouped.items;
      allMapped.forEach((item, index) => { if (mapped[index]) { item.sales.supplierId = mapped[index].sales.supplierId; item.operation.supplierId = mapped[index].operation.supplierId; item.sales.serviceType = mapped[index].sales.serviceType; item.operation.serviceType = mapped[index].operation.serviceType; } });
      report.adjustmentLines += grouped.adjustments.length;
      if (report.adjustmentSamples.length < 20 && grouped.adjustments.length) report.adjustmentSamples.push({ code: row.code, count: grouped.adjustments.length });
      if (!dryRun) {
        for (let i = 0; i < allMapped.length; i += 1) { await tx.orderSalesItem.create({ data: { orderId: order.id, ...allMapped[i].sales, sortOrder: i } }); await tx.orderOperationItem.create({ data: { orderId: order.id, ...allMapped[i].operation, sortOrder: i } }); }
        for (const adjustment of grouped.adjustments) { if (adjustment.sales) await tx.orderSalesItem.create({ data: { orderId: order.id, ...adjustment.sales, sortOrder: allMapped.length } }); if (adjustment.operation) await tx.orderOperationItem.create({ data: { orderId: order.id, ...adjustment.operation, sortOrder: allMapped.length } }); }
        for (let i = 0; i < (row.members || []).length; i += 1) { const m = row.members[i]; const fullName = text(m._name_member); if (!fullName) continue; await tx.orderMember.create({ data: { orderId: order.id, fullName, birthday: parseDate(m._birthday_member, stats), phone: text(m._phone_member) || null, email: text(m._email_member) || null, note: markerNote(text(m._position_member)), sortOrder: i } }); }
        for (let i = 0; i < (row.itinerary || []).length; i += 1) { const it = row.itinerary[i]; await tx.orderItinerary.create({ data: { orderId: order.id, dayNo: i + 1, title: text(it.title) || null, content: text(it.html || it.text) || null, note: markerNote(text(it.text)), sortOrder: i } }); }
        let paidLeft = Number(order.paidAmount || 0);
        for (let i = 0; i < (row.paymentSchedule || []).length; i += 1) { const p = row.paymentSchedule[i]; const dueAt = parseDate(p.date, stats); if (!dueAt) continue; const amount = parseNumber(p.amount, stats); paidLeft -= amount; const paid = paidLeft >= -1; /* đợt nằm trong số đã thu của đơn → đã thu, tránh nhắc nợ sai */ await tx.orderPaymentInstallment.create({ data: { orderId: order.id, label: text(p.title) || `Đợt ${i + 1}`, amount, dueAt, status: paid ? 'PAID' : 'WAITING', paidAt: paid ? dueAt : null, note: markerNote(p.note), sortOrder: i } }); }
        // row.terms chỉ chứa noteTxt (ghi chú đơn), không phải điều khoản → không nhập vào OrderTerm
      }
      add('salesItems', allMapped.length + grouped.adjustments.filter((item) => item.sales).length); add('operationItems', allMapped.length + grouped.adjustments.filter((item) => item.operation).length); add('members', (row.members || []).filter((m) => text(m._name_member)).length); add('itineraries', (row.itinerary || []).length); add('paymentInstallments', (row.paymentSchedule || []).filter((p) => parseDate(p.date, stats)).length);
    }
    report.invalidDates = stats.invalidDates; report.invalidNumbers = stats.invalidNumbers;
    return report;
  }, { timeout: 600000 });
  console.log(JSON.stringify({ ...result, dryRun, nextStep: 'node scripts/backfill-tourkit-supplier-payables.js' }, null, 2));
}

module.exports = { parseNumber, parseDate, extractSupplierCode, extractSupplierName, normalizeSupplierName, mapService, mapOrderServices, DETAIL_MARKER };
if (require.main === module) main().catch((error) => { console.error(error.message); process.exitCode = 1; }).finally(() => prisma?.$disconnect());
