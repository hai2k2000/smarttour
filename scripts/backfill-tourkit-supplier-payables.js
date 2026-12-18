#!/usr/bin/env node
'use strict';

const path = require('node:path');
const fs = require('node:fs');

const ACTOR = 'tourkit-payable-backfill';
const MARKER = '[tourkit-payable-backfill]';

function loadDotEnv(file = path.join(process.cwd(), '.env')) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.trim().match(/^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match || process.env[match[1]] !== undefined) continue;
    process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
}

function documentDate(item, order) { return item.serviceDate || order.startDate || order.createdAt; }
function entryForOrderItem(item) {
  const order = item.order;
  return { supplierId: item.supplierId, orderId: order.id, tourId: order.tours?.[0]?.id || null, sourceType: 'ORDER', sourceId: item.id, entryType: 'CREDIT', debitAmount: 0, creditAmount: item.amount, documentCode: order.systemCode, documentDate: documentDate(item, order), branch: order.branch, department: order.department, staff: order.operatorOwner || order.createdBy || order.approver || null, description: `Phải trả NCC theo chi phí đơn ${order.systemCode} ${MARKER}`, createdBy: ACTOR };
}
function entryForPaymentDebit(debit) {
  const payment = debit.payment;
  return { supplierId: debit.supplierId, orderId: debit.orderId, tourId: debit.tourId, paymentId: debit.paymentId, operationVoucherId: debit.operationVoucherId, sourceType: 'FINANCE_PAYMENT', sourceId: debit.id, entryType: 'CREDIT', debitAmount: 0, creditAmount: debit.debitAmount, documentCode: debit.documentCode, documentDate: debit.documentDate, dueDate: debit.dueDate, branch: debit.branch, department: debit.department, staff: debit.staff, description: `${debit.description || payment?.voucherName || payment?.voucherCode || 'Chi phí trả ngay'} ${MARKER}`, createdBy: ACTOR };
}
// Phiếu chi không gắn đơn chỉ được bù phần NCC đã trả VƯỢT chi phí đơn của NCC đó (tránh tính phải trả 2 lần).
function immediatePaymentEntries(orderEntries, allDebits) {
  const excess = new Map();
  for (const e of orderEntries) excess.set(e.supplierId, (excess.get(e.supplierId) || 0) - n(e.creditAmount));
  for (const d of allDebits) excess.set(d.supplierId, (excess.get(d.supplierId) || 0) + n(d.debitAmount));
  const out = [];
  for (const d of allDebits) {
    if (d.orderId) continue;
    const left = excess.get(d.supplierId) || 0;
    if (left <= 0) continue;
    const amount = Math.min(n(d.debitAmount), left);
    excess.set(d.supplierId, left - amount);
    out.push({ ...entryForPaymentDebit(d), creditAmount: amount });
  }
  return out;
}
function key(sourceType, sourceId, entryType) { return `${sourceType}|${sourceId}|${entryType}`; }
function n(value) { return Number(value || 0); }

async function main() {
  loadDotEnv();
  const { PrismaClient } = require('@prisma/client');
  const prisma = new PrismaClient();
  const dryRun = process.argv.includes('--dry-run');
  try {
    const report = await prisma.$transaction(async (tx) => {
      const items = await tx.orderOperationItem.findMany({ where: { supplierId: { not: null }, amount: { gt: 0 }, order: { deletedAt: null, status: { not: 'CANCELLED' } } }, include: { order: { select: { id: true, systemCode: true, startDate: true, createdAt: true, branch: true, department: true, operatorOwner: true, createdBy: true, approver: true, tours: { where: { deletedAt: null }, select: { id: true }, take: 1 } } } } });
      const allDebits = await tx.supplierLedgerEntry.findMany({ where: { sourceType: 'FINANCE_PAYMENT', entryType: 'DEBIT' }, include: { payment: { select: { voucherCode: true, voucherName: true } } }, orderBy: [{ documentDate: 'asc' }, { id: 'asc' }] });
      const orderEntries = items.map(entryForOrderItem);
      const desired = [...orderEntries, ...immediatePaymentEntries(orderEntries, allDebits)];
      const counts = { orderItems: { create: 0, update: 0, delete: 0, creditAmount: 0 }, immediatePayments: { create: 0, update: 0, delete: 0, creditAmount: 0 } };
      const conflicts = [];
      const desiredKeys = new Set();
      const effective = new Map();
      const current = await tx.supplierLedgerEntry.findMany({ select: { id: true, supplierId: true, sourceType: true, sourceId: true, entryType: true, creditAmount: true, debitAmount: true, createdBy: true } });
      current.forEach((row) => effective.set(row.id, row));
      for (const data of desired) {
        const k = key(data.sourceType, data.sourceId, data.entryType); desiredKeys.add(k);
        const existing = await tx.supplierLedgerEntry.findUnique({ where: { sourceType_sourceId_entryType: { sourceType: data.sourceType, sourceId: data.sourceId, entryType: data.entryType } } });
        const bucket = data.sourceType === 'ORDER' ? counts.orderItems : counts.immediatePayments;
        if (existing && existing.createdBy && existing.createdBy !== ACTOR) { conflicts.push({ sourceType: data.sourceType, sourceId: data.sourceId, entryType: data.entryType, id: existing.id, createdBy: existing.createdBy }); continue; }
        bucket[existing ? 'update' : 'create'] += 1; bucket.creditAmount += n(data.creditAmount);
        if (existing) effective.delete(existing.id);
        effective.set(`desired:${k}`, { supplierId: data.supplierId, creditAmount: data.creditAmount, debitAmount: data.debitAmount });
        if (!dryRun) await tx.supplierLedgerEntry.upsert({ where: { sourceType_sourceId_entryType: { sourceType: data.sourceType, sourceId: data.sourceId, entryType: data.entryType } }, create: data, update: data });
      }
      const stale = await tx.supplierLedgerEntry.findMany({ where: { createdBy: ACTOR }, select: { id: true, sourceType: true, sourceId: true, entryType: true } });
      for (const row of stale) {
        if (desiredKeys.has(key(row.sourceType, row.sourceId, row.entryType))) continue;
        const bucket = row.sourceType === 'ORDER' ? counts.orderItems : row.sourceType === 'FINANCE_PAYMENT' ? counts.immediatePayments : null;
        if (!bucket) continue;
        bucket.delete += 1;
        effective.delete(row.id);
        if (!dryRun) await tx.supplierLedgerEntry.delete({ where: { id: row.id } });
      }
      const all = dryRun ? [...effective.values()] : await tx.supplierLedgerEntry.findMany({ select: { supplierId: true, creditAmount: true, debitAmount: true } });
      const totals = all.reduce((a, row) => { a.credit += n(row.creditAmount); a.debit += n(row.debitAmount); return a; }, { credit: 0, debit: 0 });
      const grouped = new Map();
      all.forEach((row) => { const item = grouped.get(row.supplierId) || { credit: 0, debit: 0 }; item.credit += n(row.creditAmount); item.debit += n(row.debitAmount); grouped.set(row.supplierId, item); });
      const negativeDebtSamples = [...grouped.entries()].filter(([, v]) => v.credit - v.debit < 0).slice(0, 10).map(([supplierId, v]) => ({ supplierId, debt: v.credit - v.debit }));
      return { dryRun, orderItems: counts.orderItems, immediatePayments: counts.immediatePayments, conflicts, totals: { payable: totals.credit, paid: totals.debit, debt: totals.credit - totals.debit }, negativeDebtSamples };
    }, { timeout: 600000 });
    console.log(JSON.stringify(report, null, 2));
  } finally { await prisma.$disconnect(); }
}

module.exports = { immediatePaymentEntries, documentDate, entryForOrderItem, entryForPaymentDebit, key };
if (require.main === module) main().catch((error) => { console.error(error.stack || error.message); process.exitCode = 1; });
