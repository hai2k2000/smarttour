import { NotFoundException } from '@nestjs/common';
import { FinanceApprovalStatus, OrderType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser } from '../auth/data-scope';

/**
 * Data for the tour paperwork printed from one order: tour order (lệnh điều tour),
 * settlement (quyết toán) in three layouts, member lists and the handover sheet. FIT orders also carry
 * their hold groups for the booking confirmation (xác nhận giữ chỗ) and the member list per group.
 * All layouts are rendered on the web side from this one persisted snapshot.
 */

// Contact fields let a booking request be emailed to the supplier; no tax, bank or pricing-policy fields.
const supplierSelect = { id: true, supplierCode: true, name: true, contactPerson: true, phone: true, email: true } satisfies Prisma.SupplierSelect;
const serviceSelect = { id: true, sku: true, serviceName: true } satisfies Prisma.SupplierServiceSelect;

export async function getOrderTourDocuments(prisma: PrismaService, type: OrderType, id: string, user?: RequestUser) {
  const order = await prisma.order.findFirst({
    where: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ id, type, deletedAt: null }, user),
    select: {
      id: true,
      type: true,
      systemCode: true,
      tourCode: true,
      name: true,
      route: true,
      startDate: true,
      endDate: true,
      status: true,
      currency: true,
      createdBy: true,
      branch: true,
      department: true,
      customerName: true,
      customerPhone: true,
      customerEmail: true,
      agencyName: true,
      operatorOwner: true,
      approver: true,
      adultQty: true,
      childQty: true,
      infantQty: true,
      quantity: true,
      transportType: true,
      pickupPoint: true,
      dropoffPoint: true,
      totalRevenue: true,
      paidAmount: true,
      remainingRevenue: true,
      totalCost: true,
      paidCost: true,
      remainingCost: true,
      profit: true,
      commission: true,
      settledAt: true,
      note: true,
      handoverRequest: true,
      guides: { select: { id: true, guideName: true, phone: true, language: true, note: true } },
      itineraries: {
        select: { id: true, dayNo: true, title: true, content: true, destination: true, meals: true, hotel: true, restaurant: true, note: true },
        orderBy: [{ sortOrder: 'asc' }, { dayNo: 'asc' }],
      },
      handoverItems: { select: { id: true, itemName: true, quantity: true, note: true }, orderBy: { sortOrder: 'asc' } },
      salesItems: {
        select: { id: true, serviceType: true, description: true, quantity: true, serviceCount: true, unitPrice: true, vat: true, amount: true, note: true },
        orderBy: { sortOrder: 'asc' },
      },
      operationItems: {
        select: {
          id: true,
          serviceType: true,
          bookingCode: true,
          serviceDate: true,
          quantity: true,
          netPrice: true,
          vat: true,
          amount: true,
          status: true,
          note: true,
          supplier: { select: supplierSelect },
          service: { select: serviceSelect },
        },
        orderBy: { sortOrder: 'asc' },
      },
      members: {
        select: { id: true, fullName: true, gender: true, birthday: true, phone: true, identityNumber: true, nationality: true, passengerType: true, ticketNumber: true, note: true, holdGroupId: true },
        orderBy: { sortOrder: 'asc' },
      },
      holdGroups: {
        select: {
          id: true,
          code: true,
          agencyName: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          adultQty: true,
          childQty: true,
          infantQty: true,
          adultPrice: true,
          childPrice: true,
          infantPrice: true,
          surcharge: true,
          discount: true,
          amount: true,
          depositRequired: true,
          paidAmount: true,
          holdUntil: true,
          depositDeadline: true,
          status: true,
          salesOwner: true,
          note: true,
          customer: { select: { fullName: true } },
        },
        orderBy: { code: 'asc' },
      },
      financeReceipts: {
        // Approved customer receipts, for the payment request (đề nghị thanh toán). Reversals are skipped like payments below.
        where: { receipt: { deletedAt: null, approvalStatus: FinanceApprovalStatus.APPROVED, reversalOfId: null } },
        select: { amount: true, receipt: { select: { receiptCode: true, paymentDate: true, transferDate: true, documentDate: true, paymentMethod: true } } },
      },
      financePayments: {
        // Reversal rows of cancelled payments are APPROVED too; skip them so a cancelled payment nets to zero.
        where: { deletedAt: null, approvalStatus: FinanceApprovalStatus.APPROVED, reversalOfId: null },
        select: { supplierId: true, paymentAmount: true },
      },
    } satisfies Prisma.OrderSelect,
  });

  if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
  const company = await prisma.companySetting.findUnique({
    where: { id: 'default' },
    select: { name: true, legalName: true, address: true, phone: true, email: true, website: true, taxCode: true, bankAccount: true },
  });

  const paidBySupplier = new Map<string, number>();
  for (const payment of order.financePayments) {
    if (!payment.supplierId) continue;
    paidBySupplier.set(payment.supplierId, (paidBySupplier.get(payment.supplierId) ?? 0) + number(payment.paymentAmount));
  }

  const operationItems = order.operationItems.map((row) => ({
    id: row.id,
    serviceType: row.serviceType,
    serviceName: row.service?.serviceName ?? null,
    bookingCode: row.bookingCode,
    serviceDate: iso(row.serviceDate),
    quantity: number(row.quantity),
    netPrice: number(row.netPrice),
    vat: number(row.vat),
    amount: number(row.amount),
    status: row.status,
    note: row.note,
    supplier: row.supplier,
  }));

  return {
    version: 1,
    generatedAt: new Date().toISOString(),
    order: {
      id: order.id,
      type: order.type,
      systemCode: order.systemCode,
      tourCode: order.tourCode,
      name: order.name,
      route: order.route,
      startDate: iso(order.startDate),
      endDate: iso(order.endDate),
      status: order.status,
      currency: order.currency,
      createdBy: order.createdBy,
      branch: order.branch,
      department: order.department,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      customerEmail: order.customerEmail,
      agencyName: order.agencyName,
      operatorOwner: order.operatorOwner,
      approver: order.approver,
      adultQty: order.adultQty,
      childQty: order.childQty,
      infantQty: order.infantQty,
      quantity: order.quantity,
      transportType: order.transportType,
      pickupPoint: order.pickupPoint,
      dropoffPoint: order.dropoffPoint,
      settledAt: iso(order.settledAt),
      note: order.note,
      handoverRequest: order.handoverRequest,
    },
    summary: {
      totalRevenue: number(order.totalRevenue),
      paidAmount: number(order.paidAmount),
      remainingRevenue: number(order.remainingRevenue),
      totalCost: number(order.totalCost),
      paidCost: number(order.paidCost),
      remainingCost: number(order.remainingCost),
      profit: number(order.profit),
      commission: number(order.commission),
    },
    guides: order.guides,
    itineraries: order.itineraries,
    handoverItems: order.handoverItems,
    salesItems: order.salesItems.map((row) => ({
      id: row.id,
      serviceType: row.serviceType,
      description: row.description,
      quantity: number(row.quantity),
      serviceCount: number(row.serviceCount),
      unitPrice: number(row.unitPrice),
      vat: number(row.vat),
      amount: number(row.amount),
      note: row.note,
    })),
    operationItems,
    supplierPaid: Object.fromEntries(paidBySupplier),
    company: company ?? null,
    receipts: order.financeReceipts
      .map((line) => ({
        code: line.receipt.receiptCode,
        date: iso(line.receipt.paymentDate ?? line.receipt.transferDate ?? line.receipt.documentDate),
        method: line.receipt.paymentMethod,
        amount: number(line.amount),
      }))
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '')),
    members: order.members.map((row) => ({
      id: row.id,
      fullName: row.fullName,
      gender: row.gender,
      birthday: iso(row.birthday),
      phone: row.phone,
      identityNumber: row.identityNumber,
      nationality: row.nationality,
      passengerType: row.passengerType,
      ticketNumber: row.ticketNumber,
      note: row.note,
      holdGroupId: row.holdGroupId,
    })),
    holdGroups: order.holdGroups.map((group) => ({
      id: group.id,
      code: group.code,
      customerName: group.customer?.fullName ?? null,
      agencyName: group.agencyName,
      contactName: group.contactName,
      contactPhone: group.contactPhone,
      contactEmail: group.contactEmail,
      adultQty: group.adultQty,
      childQty: group.childQty,
      infantQty: group.infantQty,
      adultPrice: number(group.adultPrice),
      childPrice: number(group.childPrice),
      infantPrice: number(group.infantPrice),
      surcharge: number(group.surcharge),
      discount: number(group.discount),
      amount: number(group.amount),
      depositRequired: number(group.depositRequired),
      paidAmount: number(group.paidAmount),
      holdUntil: iso(group.holdUntil),
      depositDeadline: iso(group.depositDeadline),
      status: group.status,
      salesOwner: group.salesOwner,
      note: group.note,
    })),
  };
}

function number(value: unknown) {
  const normalized = Number(value);
  return Number.isFinite(normalized) ? normalized : 0;
}

function iso(value?: Date | null) {
  return value ? value.toISOString() : null;
}
