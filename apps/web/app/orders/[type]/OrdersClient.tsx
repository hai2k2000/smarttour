'use client';
import MemberIdScanner from './MemberIdScanner';
import OrderGroupEmail from './OrderGroupEmail';

import { zodResolver } from '@hookform/resolvers/zod';
import { createColumnHelper, flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { Copy, Lock, LockOpen, Pencil, Plus, Save, Search, Trash2, X } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { FieldArrayWithId, useFieldArray, useForm, UseFieldArrayReturn, UseFormRegister, UseFormSetValue, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';
import { viStatus } from '../../i18n';
import { PermissionNotice, usePermissions } from '../../usePermissions';
import type { OrderConfig, OrderRouteType } from '../order-config';
import OrderDocumentActions from './OrderDocumentActions';
import OrderTourDocumentActions from './OrderTourDocumentActions';
import OrderBulkDepartures from './OrderBulkDepartures';
import OrderBulkPrice from './OrderBulkPrice';
import OrderInvoiceRequests, { type InvoiceRequestOrder } from './OrderInvoiceRequests';
import OrderListTabs, { type OrderListBucket, type OrderListSummary } from './OrderListTabs';
import HotelBookingApproval, { HOTEL_STAGE_LABELS, pickBookingApproval, type BookingApprovalInfo } from './HotelBookingApproval';
import OrderFinancePanel, { type OrderFinanceOrder } from './OrderFinancePanel';
import OrderHoldGroupsPanel, { HoldGroupOptionsContext, HoldGroupSelect, type HoldGroupOrder } from './OrderHoldGroupsPanel';
import { CustomerPicker, GuidePickerCell, OrderPickerContext, ServicePickerCell, SupplierPickerCell, useOrderPickerData } from './OrderPickers';
import { StaffSelect } from '../../StaffSelect';
import { groupFlightDeadlineText, groupFlightSteps, nextGroupFlightDeadline } from './group-flight';
import OrderSurveyLink from './OrderSurveyLink';

type RowColumn = [string, string, ('text' | 'number' | 'date' | 'datetime-local' | 'textarea' | 'status' | 'passengerType' | 'language' | 'supplier' | 'hotelService' | 'anySupplier' | 'anyService' | 'guidePick' | 'holdGroup' | 'guideSettlement')?];

type OrderSummary = {
  id: string;
  systemCode: string;
  tourCode: string | null;
  holdCode?: string | null;
  ticketType?: string | null;
  ticketStatus?: string | null;
  bookingDate?: string | null;
  visaStatus?: string | null;
  bookingApprovalStatus?: string | null;
  hotelStage?: string | null;
  visaSubmittedAt?: string | null;
  visaProcessingDays?: number | null;
  visaReturnDate?: string | null;
  airline?: string | null;
  seatTotal?: number | null;
  depositAmount?: string | number | null;
  depositDeadline?: string | null;
  nameDeadline?: string | null;
  ticketDeadline?: string | null;
  name: string;
  customerName: string | null;
  customerPhone: string | null;
  startDate: string | null;
  endDate: string | null;
  totalRevenue: string;
  paidAmount: string;
  remainingRevenue: string;
  totalCost: string;
  paidCost: string;
  remainingCost: string;
  profit: string;
  commissionStatus?: string;
  status: string;
  costStatus: string;
  _count?: { members: number; salesItems: number; operationItems: number };
};

type SerializedNumber = number | string | null;
type SerializedDate = string | null;

type HotelProfileOption = {
  hotelProject: string | null;
  classHotel: string | null;
};

type HotelSupplierServiceOption = {
  id: string;
  sku: string | null;
  serviceName: string;
  netPrice: SerializedNumber;
  sellingPrice: SerializedNumber;
  status: string;
  selectable?: boolean;
};

type HotelAllotmentOption = {
  id: string;
  serviceId: string | null;
  serviceName: string;
  startDate: SerializedDate;
  endDate: SerializedDate;
  dayType: string;
  allotmentQty: SerializedNumber;
  bookedQty: SerializedNumber;
  lockedQty: SerializedNumber;
  cutoffDays: SerializedNumber;
  netCostPerDay: SerializedNumber;
  sellingPricePerDay: SerializedNumber;
  status: string;
};

export type HotelSupplierOption = {
  id: string;
  supplierCode: string | null;
  name: string;
  province: string | null;
  selectable?: boolean;
  hotelProfile: HotelProfileOption | null;
  supplierServices: HotelSupplierServiceOption[];
  allotments: HotelAllotmentOption[];
};

type HotelServiceOption = HotelSupplierServiceOption & {
  supplierId: string;
  supplierName: string;
  selectable: boolean;
  allotments: HotelAllotmentOption[];
};

const rowId = { id: z.string().default('') };
const salesSchema = z.object({ ...rowId, serviceType: z.string().default(''), supplierId: z.string().default(''), serviceId: z.string().default(''), description: z.string().default(''), quantity: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3ng kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1), serviceCount: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3t kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1), unitPrice: z.coerce.number().min(0, '\u0110\u01a1n gi\u00e1 kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0), vat: z.coerce.number().min(0, 'VAT kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0), note: z.string().default('') });
const operationSchema = z.object({ ...rowId, serviceType: z.string().default(''), supplierId: z.string().default(''), serviceId: z.string().default(''), bookingCode: z.string().default(''), serviceDate: z.string().default(''), quantity: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3ng kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1), netPrice: z.coerce.number().min(0, 'Gi\u00e1 NET kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0), vat: z.coerce.number().min(0, 'VAT kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0), status: z.string().default('WAITING'), note: z.string().default('') });
const memberSchema = z.object({ ...rowId, fullName: z.string().default(''), gender: z.string().default(''), birthday: z.string().default(''), phone: z.string().default(''), email: z.string().default(''), identityNumber: z.string().default(''), issuedDate: z.string().default(''), expiryDate: z.string().default(''), nationality: z.string().default(''), passengerType: z.string().default('ADULT'), ticketNumber: z.string().default(''), note: z.string().default(''), holdGroupId: z.string().default('') });
const itinerarySchema = z.object({ ...rowId, dayNo: z.coerce.number().min(1, 'Ng\u00e0y l\u1ecbch tr\u00ecnh ph\u1ea3i t\u1eeb 1').default(1), title: z.string().default(''), content: z.string().default(''), period: z.string().default(''), destination: z.string().default(''), meals: z.string().default(''), hotel: z.string().default(''), restaurant: z.string().default(''), services: z.string().default(''), note: z.string().default('') });
const handoverSchema = z.object({ ...rowId, itemName: z.string().default(''), quantity: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3ng kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1), note: z.string().default('') });
const surveySchema = z.object({ ...rowId, question: z.string().default(''), note: z.string().default('') });
const termSchema = z.object({ ...rowId, language: z.string().default('VN'), terms: z.string().default(''), notes: z.string().default('') });
const budgetSchema = z.object({ ...rowId, serviceType: z.string().default(''), supplierId: z.string().default(''), serviceId: z.string().default(''), description: z.string().default(''), quantity: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3ng kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1), serviceCount: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3t kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1), netPrice: z.coerce.number().min(0, 'Gi\u00e1 NET kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0), vat: z.coerce.number().min(0, 'VAT kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0), note: z.string().default('') });
const profitShareSchema = z.object({ id: z.string().optional(), staffName: z.string().default(''), percent: z.coerce.number().min(0, 'Tỷ lệ không được âm').max(100, 'Tỷ lệ tối đa 100%').default(0), note: z.string().default('') });
const guideSchema = z.object({ ...rowId, guideId: z.string().default(''), guideName: z.string().default(''), phone: z.string().default(''), language: z.string().default(''), note: z.string().default(''), advanceAmount: z.coerce.number().min(0, 'Số tiền không được âm').default(0), collectedAmount: z.coerce.number().min(0, 'Số tiền không được âm').default(0), spentAmount: z.coerce.number().min(0, 'Số tiền không được âm').default(0), settlementStatus: z.string().default('') });

const orderSchema = z.object({
  systemCode: z.string().trim().refine((value) => value === '' || value.length >= 2, 'Mã hệ thống tối thiểu 2 ký tự, hoặc để trống để tự sinh'),
  tourCode: z.string().default(''),
  holdCode: z.string().default(''),
  name: z.string().min(2, 'Nhập tên đơn hàng'),
  route: z.string().default(''),
  marketGroup: z.string().default('Khác'),
  bookingDate: z.string().default(''),
  salesChannel: z.enum(['ONLINE', 'OFFLINE']).default('OFFLINE'),
  paymentDate: z.string().default(''),
  startDate: z.string().default(''),
  endDate: z.string().default(''),
  status: z.string().default('UPCOMING'),
  tourCategory: z.string().default('Khác'),
  currency: z.string().default('VND'),
  exchangeRate: z.coerce.number().default(1),
  createdBy: z.string().default('Điều hành'),
  createdDate: z.string().default(''),
  branch: z.string().default(''),
  customerId: z.string().default(''),
  customerName: z.string().default(''),
  customerType: z.string().default('Cá nhân'),
  customerPhone: z.string().default(''),
  customerEmail: z.string().email('Email không hợp lệ').or(z.literal('')).default(''),
  customerAddress: z.string().default(''),
  agencyName: z.string().default(''),
  collaborator: z.string().default(''),
  operatorOwner: z.string().default(''),
  adultQty: z.coerce.number().min(0, 'S\u1ed1 ng\u01b0\u1eddi l\u1edbn kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  childQty: z.coerce.number().min(0, 'S\u1ed1 tr\u1ebb em kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  infantQty: z.coerce.number().min(0, 'S\u1ed1 em b\u00e9 kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  quantity: z.coerce.number().min(0, 'S\u1ed1 l\u01b0\u1ee3ng kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(1),
  roomClass: z.string().default(''),
  servicePackage: z.string().default(''),
  transportType: z.string().default(''),
  pickupPoint: z.string().default(''),
  dropoffPoint: z.string().default(''),
  seatTotal: z.coerce.number().min(0, 'T\u1ed5ng ch\u1ed7 kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  seatHeld: z.coerce.number().min(0, 'S\u1ed1 ch\u1ed7 gi\u1eef kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  seatSold: z.coerce.number().min(0, 'S\u1ed1 ch\u1ed7 b\u00e1n kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  allowOverbooking: z.boolean().default(false),
  publicSchedule: z.boolean().default(false),
  publicPrice: z.string().default(''),
  receiveDeadline: z.string().default(''),
  closeDeadline: z.string().default(''),
  visaStatus: z.string().default('NEW'),
  ticketType: z.string().default(''),
  ticketStatus: z.string().default('HOLDING'),
  hotelStage: z.string().default(''),
  visaCountry: z.string().default(''),
  visaType: z.string().default(''),
  visaSubmittedAt: z.string().default(''),
  visaProcessingDays: z.coerce.number().min(0).default(0),
  visaReturnDate: z.string().default(''),
  airline: z.string().default(''),
  depositAmount: z.string().default(''),
  depositDeadline: z.string().default(''),
  nameDeadline: z.string().default(''),
  ticketDeadline: z.string().default(''),
  paidAmount: z.coerce.number().min(0, 'S\u1ed1 ti\u1ec1n \u0111\u00e3 thu kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  paidCost: z.coerce.number().min(0, 'S\u1ed1 ti\u1ec1n \u0111\u00e3 chi kh\u00f4ng \u0111\u01b0\u1ee3c \u00e2m').default(0),
  commission: z.coerce.number().default(0),
  note: z.string().default(''),
  handoverRequest: z.string().default('1. Gọi làm quen khách và tạo nhóm Zalo.\n2. Cập nhật điều hành trong nhóm.\n3. Hỗ trợ khách trong hành trình.\n4. Báo cáo phát sinh.'),
  surveyDescription: z.string().default(''),
  guides: z.array(guideSchema).default([]),
  salesItems: z.array(salesSchema).default([]),
  operationItems: z.array(operationSchema).default([]),
  budgetItems: z.array(budgetSchema).default([]),
  members: z.array(memberSchema).default([]),
  itineraries: z.array(itinerarySchema).default([]),
  handoverItems: z.array(handoverSchema).default([]),
  profitShares: z.array(profitShareSchema).default([]),
  surveyQuestions: z.array(surveySchema).default([]),
  terms: z.array(termSchema).default([]),
});

type OrderForm = z.infer<typeof orderSchema>;
type ArrayName = 'profitShares' | 'salesItems' | 'operationItems' | 'budgetItems' | 'members' | 'itineraries' | 'handoverItems' | 'surveyQuestions' | 'terms' | 'guides';
const emptySales = { id: '', serviceType: '', supplierId: '', serviceId: '', description: '', quantity: 1, serviceCount: 1, unitPrice: 0, vat: 0, note: '' };
const emptyBudget = { id: '', serviceType: '', supplierId: '', serviceId: '', description: '', quantity: 1, serviceCount: 1, netPrice: 0, vat: 0, note: '' };
const emptyOperation = { id: '', serviceType: '', supplierId: '', serviceId: '', bookingCode: '', serviceDate: '', quantity: 1, netPrice: 0, vat: 0, status: 'WAITING', note: '' };
const emptyMember = { id: '', fullName: '', gender: '', birthday: '', phone: '', email: '', identityNumber: '', issuedDate: '', expiryDate: '', nationality: '', passengerType: 'ADULT', ticketNumber: '', note: '', holdGroupId: '' };
const defaultHandoverItems = [{ id: '', itemName: 'Rooming list', quantity: 1, note: '' }, { id: '', itemName: 'Chương trình tour', quantity: 1, note: '' }];
const defaultSurveyQuestions = [{ id: '', question: 'Chất lượng dịch vụ', note: '' }, { id: '', question: 'Mức độ hài lòng chung', note: '' }];
const statusOptions = ['DRAFT', 'UPCOMING', 'RUNNING', 'COMPLETED', 'CANCELLED'];
const stepDescriptions = [
  'Nhập số lượng, chỗ và các dòng doanh thu để hệ thống tính tổng thu.',
  'Hoàn thiện thông tin tour, khách hàng, lịch trình và danh sách thành viên.',
  'Lập dự toán dịch vụ và chi phí dự kiến trước khi chuyển điều hành.',
  'Theo dõi dịch vụ điều hành, hướng dẫn viên và trạng thái xác nhận.',
  'Chuẩn bị nội dung bàn giao và danh sách tài liệu/quà tặng.',
  'Thiết lập phiếu đánh giá dịch vụ và điều khoản sau tour.',
];

function makeDefaultValues(): OrderForm {
  return {
    systemCode: '',
    tourCode: '',
    holdCode: '',
    name: '',
    route: '',
    marketGroup: 'Khác',
    bookingDate: '',
    salesChannel: 'OFFLINE',
    paymentDate: '',
    startDate: '',
    endDate: '',
    status: 'UPCOMING',
    tourCategory: 'Khác',
    currency: 'VND',
    exchangeRate: 1,
    createdBy: 'Điều hành',
    createdDate: '',
    branch: '',
    customerId: '',
    customerName: '',
    customerType: 'Cá nhân',
    customerPhone: '',
    customerEmail: '',
    customerAddress: '',
    agencyName: '',
    collaborator: '',
    operatorOwner: '',
    adultQty: 0,
    childQty: 0,
    infantQty: 0,
    quantity: 1,
    roomClass: '',
    servicePackage: '',
    transportType: '',
    pickupPoint: '',
    dropoffPoint: '',
    seatTotal: 0,
    seatHeld: 0,
    seatSold: 0,
    allowOverbooking: false,
    publicSchedule: false,
    publicPrice: '',
    receiveDeadline: '',
    closeDeadline: '',
    visaStatus: 'NEW', ticketType: '', ticketStatus: 'HOLDING', hotelStage: '', visaCountry: '', visaType: '', visaSubmittedAt: '', visaProcessingDays: 0, visaReturnDate: '',
    airline: '', depositAmount: '', depositDeadline: '', nameDeadline: '', ticketDeadline: '',
    paidAmount: 0,
    paidCost: 0,
    commission: 0,
    note: '',
    handoverRequest: '1. Gọi làm quen khách và tạo nhóm Zalo.\n2. Cập nhật điều hành trong nhóm.\n3. Hỗ trợ khách trong hành trình.\n4. Báo cáo phát sinh.',
    surveyDescription: '',
    guides: [{ id: '', guideId: '', guideName: '', phone: '', language: '', note: '', advanceAmount: 0, collectedAmount: 0, spentAmount: 0, settlementStatus: '' }],
    salesItems: [{ ...emptySales }],
    operationItems: [{ ...emptyOperation }],
    budgetItems: [{ ...emptyBudget }],
    members: [{ ...emptyMember }],
    itineraries: [{ id: '', dayNo: 1, title: '', content: '', period: '', destination: '', meals: '', hotel: '', restaurant: '', services: '', note: '' }],
    handoverItems: defaultHandoverItems.map((item) => ({ ...item })),
    profitShares: [],
    surveyQuestions: defaultSurveyQuestions.map((item) => ({ ...item })),
    terms: [{ id: '', language: 'VN', terms: '', notes: '' }],
  };
}

function browserApiBase() {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
  if (typeof window === 'undefined') return apiBase;
  if (apiBase.includes('smarttour-api-1')) return `http://${window.location.hostname}:4000`;
  return apiBase;
}
function money(value: unknown) { return safeNumber(value).toLocaleString('vi-VN', { maximumFractionDigits: 0 }); }
function safeNumber(value: unknown) { const parsed = Number(value ?? 0); return Number.isFinite(parsed) ? parsed : 0; }
function lineRevenue(i: Partial<OrderForm['salesItems'][number]>) { return safeNumber(i.quantity ?? 1) * safeNumber(i.serviceCount ?? 1) * safeNumber(i.unitPrice) * (1 + safeNumber(i.vat) / 100); }
function lineCost(i: Partial<OrderForm['operationItems'][number]>) { return safeNumber(i.quantity ?? 1) * safeNumber(i.netPrice) * (1 + safeNumber(i.vat) / 100); }
function dateOnly(value?: string | null) { return value ? String(value).slice(0, 10) : ''; }
function dateTimeLocal(value?: string | null) { return value ? String(value).slice(0, 16) : ''; }
function text(value: unknown) { return typeof value === 'string' ? value.trim() : ''; }
function hasAnyText(row: Record<string, unknown>, keys: string[]) { return keys.some((key) => Boolean(text(row[key]))); }
// API rows carry null for empty columns; drop them so the form defaults ('') apply.
function withoutNulls(row: Record<string, unknown>) { return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== null)); }
function cleanRow<T extends Record<string, unknown>>(row: T, keepNull = false) { return Object.fromEntries(Object.entries(row).filter(([, value]) => value !== '' && value !== undefined && (keepNull || value !== null))); }
async function apiMessage(response: Response) {
  const data = await response.json().catch(() => ({}));
  return data.message || response.statusText || `HTTP ${response.status}`;
}
function statusClass(status: string) { return `statusPill status-${status.toLowerCase()}`; }

function hotelAllotmentRemaining(allotments: HotelAllotmentOption[], serviceDate?: string, orderStartDate?: string) {
  const target = dateOnly(serviceDate || orderStartDate);
  return allotments
    .filter((row) => !target || ((!row.startDate || dateOnly(row.startDate) <= target) && (!row.endDate || dateOnly(row.endDate) >= target)))
    .reduce((sum, row) => sum + Math.max(0, safeNumber(row.allotmentQty) - safeNumber(row.bookedQty) - safeNumber(row.lockedQty)), 0);
}

function flattenHotelServiceOptions(suppliers: HotelSupplierOption[]): HotelServiceOption[] {
  return suppliers.flatMap((supplier) => (supplier.supplierServices || []).map((service) => ({
    ...service,
    supplierId: supplier.id,
    supplierName: supplier.name,
    selectable: service.selectable ?? service.status === 'ACTIVE',
    allotments: (supplier.allotments || []).filter((row) => row.serviceId === service.id),
  })));
}

function mergePersistedHotelOptions(options: HotelSupplierOption[], order: any): HotelSupplierOption[] {
  const merged = options.map((supplier) => ({
    ...supplier,
    supplierServices: [...(supplier.supplierServices || [])],
    allotments: [...(supplier.allotments || [])],
  }));
  const suppliersById = new Map(merged.map((supplier) => [supplier.id, supplier]));
  const serviceIds = new Set(flattenHotelServiceOptions(merged).map((service) => service.id));
  const rows = [...(Array.isArray(order?.salesItems) ? order.salesItems : []), ...(Array.isArray(order?.operationItems) ? order.operationItems : [])];

  for (const row of rows) {
    const persistedSupplier = row?.supplier;
    const persistedService = row?.service;
    const supplierId = text(persistedSupplier?.id) || text(row?.supplierId);
    if (!supplierId) continue;

    let supplier = suppliersById.get(supplierId);
    if (!supplier) {
      if (!persistedSupplier) continue;
      supplier = {
        id: supplierId,
        supplierCode: text(persistedSupplier.supplierCode) || null,
        name: text(persistedSupplier.name) || supplierId,
        province: text(persistedSupplier.province) || null,
        selectable: false,
        hotelProfile: persistedSupplier.hotelProfile || null,
        supplierServices: [],
        allotments: [],
      };
      merged.push(supplier);
      suppliersById.set(supplierId, supplier);
    }

    const serviceId = text(persistedService?.id) || text(row?.serviceId);
    if (!serviceId || !persistedService || serviceIds.has(serviceId)) continue;
    supplier.supplierServices.push({
      id: serviceId,
      sku: text(persistedService.sku) || null,
      serviceName: text(persistedService.serviceName) || text(row?.description) || text(row?.serviceType) || serviceId,
      netPrice: persistedService.netPrice ?? row?.netPrice ?? null,
      sellingPrice: persistedService.sellingPrice ?? row?.unitPrice ?? null,
      status: text(persistedService.status),
      selectable: false,
    });
    serviceIds.add(serviceId);
  }

  return merged;
}

function mapOrderToForm(order: any): OrderForm {
  const defaults = makeDefaultValues();
  return {
    ...defaults,
    // API detail returns null for empty columns; keep the form defaults ('') so validation passes.
    ...withoutNulls(order),
    bookingDate: dateOnly(order.bookingDate),
    paymentDate: dateOnly(order.paymentDate),
    startDate: dateOnly(order.startDate),
    endDate: dateOnly(order.endDate),
    createdDate: dateOnly(order.createdDate),
    receiveDeadline: dateTimeLocal(order.receiveDeadline),
    closeDeadline: dateTimeLocal(order.closeDeadline),
    visaSubmittedAt: dateOnly(order.visaSubmittedAt), visaReturnDate: dateOnly(order.visaReturnDate),
    depositDeadline: dateOnly(order.depositDeadline), nameDeadline: dateOnly(order.nameDeadline), ticketDeadline: dateOnly(order.ticketDeadline),
    depositAmount: order.depositAmount == null ? '' : String(Number(order.depositAmount)),
    salesItems: Array.isArray(order.salesItems) && order.salesItems.length ? order.salesItems.map((i: any) => ({ ...emptySales, ...withoutNulls(i), quantity: safeNumber(i.quantity ?? 1), serviceCount: safeNumber(i.serviceCount ?? 1), unitPrice: safeNumber(i.unitPrice), vat: safeNumber(i.vat) })) : [{ ...emptySales }],
    operationItems: Array.isArray(order.operationItems) && order.operationItems.length ? order.operationItems.map((i: any) => ({ ...emptyOperation, ...withoutNulls(i), serviceDate: dateOnly(i.serviceDate), quantity: safeNumber(i.quantity ?? 1), netPrice: safeNumber(i.netPrice), vat: safeNumber(i.vat) })) : [{ ...emptyOperation }],
    budgetItems: Array.isArray(order.budgetItems) && order.budgetItems.length ? order.budgetItems.map((i: any) => ({ ...emptyBudget, ...withoutNulls(i), quantity: safeNumber(i.quantity ?? 1), serviceCount: safeNumber(i.serviceCount ?? 1), netPrice: safeNumber(i.netPrice), vat: safeNumber(i.vat) })) : [{ ...emptyBudget }],
    members: Array.isArray(order.members) && order.members.length ? order.members.map((i: any) => ({ ...emptyMember, ...withoutNulls(i), birthday: dateOnly(i.birthday), issuedDate: dateOnly(i.issuedDate), expiryDate: dateOnly(i.expiryDate) })) : [{ ...emptyMember }],
    itineraries: Array.isArray(order.itineraries) && order.itineraries.length ? order.itineraries.map((i: any) => ({ ...defaults.itineraries[0], ...withoutNulls(i), dayNo: safeNumber(i.dayNo ?? 1) })) : defaults.itineraries,
    guides: Array.isArray(order.guides) && order.guides.length ? order.guides.map((i: any) => ({ ...defaults.guides[0], ...withoutNulls(i) })) : defaults.guides,
    profitShares: Array.isArray(order.profitShares) ? order.profitShares.map((i: any) => ({ id: '', note: '', ...withoutNulls(i), percent: safeNumber(i.percent) })) : [],
    handoverItems: Array.isArray(order.handoverItems) && order.handoverItems.length ? order.handoverItems.map((i: any) => ({ id: '', itemName: '', note: '', ...withoutNulls(i), quantity: safeNumber(i.quantity ?? 1) })) : defaults.handoverItems,
    surveyQuestions: Array.isArray(order.surveyQuestions) && order.surveyQuestions.length ? order.surveyQuestions.map((i: any) => ({ id: '', question: '', note: '', ...withoutNulls(i) })) : defaults.surveyQuestions,
    terms: Array.isArray(order.terms) && order.terms.length ? order.terms.map((i: any) => ({ id: '', language: 'VN', terms: '', notes: '', ...withoutNulls(i) })) : defaults.terms,
    paidAmount: safeNumber(order.paidAmount),
    paidCost: safeNumber(order.paidCost),
    commission: safeNumber(order.commission),
    exchangeRate: safeNumber(order.exchangeRate || 1),
    adultQty: safeNumber(order.adultQty),
    childQty: safeNumber(order.childQty),
    infantQty: safeNumber(order.infantQty),
    quantity: safeNumber(order.quantity ?? 1),
    seatTotal: safeNumber(order.seatTotal),
    seatHeld: safeNumber(order.seatHeld),
    seatSold: safeNumber(order.seatSold),
    publicSchedule: Boolean(order.publicSchedule),
    publicPrice: order.publicPrice == null ? '' : String(order.publicPrice),
  };
}

function stripLifecycleStatusForUpdate(payload: Record<string, unknown>) {
  const copy = { ...payload };
  delete copy.status;
  return copy;
}

function confirmSensitiveOrderAction(action: 'settle' | 'unlock') {
  if (typeof window === 'undefined') return true;
  const message = action === 'settle'
    ? 'X\u00e1c nh\u1eadn ch\u1ed1t quy\u1ebft to\u00e1n \u0111\u01a1n h\u00e0ng? Sau khi ch\u1ed1t, \u0111\u01a1n h\u00e0ng s\u1ebd b\u1ecb kh\u00f3a kh\u1ecfi c\u00e1c thay \u0111\u1ed5i th\u01b0\u1eddng.'
    : 'X\u00e1c nh\u1eadn m\u1edf kh\u00f3a quy\u1ebft to\u00e1n \u0111\u01a1n h\u00e0ng? H\u00e0nh \u0111\u1ed9ng n\u00e0y s\u1ebd \u0111\u01b0\u1ee3c ghi nh\u1eadn trong l\u1ecbch s\u1eed.';
  return window.confirm(message);
}

function buildPayload(data: OrderForm, editing: boolean) {
  // Paid amounts come from approved receipts/payments; the API ignores them.
  const { paidAmount: _paidAmount, paidCost: _paidCost, ...rest } = data;
  // On edit an emptied field is sent as null so the API clears it; on create it is just left out.
  const top = editing ? Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, value === '' ? null : value])) : rest;
  return cleanRow({
    ...top,
    publicPrice: data.publicPrice.trim() === '' ? (editing ? null : undefined) : Number(data.publicPrice),
    depositAmount: data.depositAmount.trim() === '' ? (editing ? null : undefined) : Number(data.depositAmount),
    hotelStage: data.hotelStage ? data.hotelStage : undefined,
    guides: data.guides.filter((row) => hasAnyText(row, ['guideId', 'guideName', 'phone', 'language', 'note'])).map((row) => cleanRow(row)),
    budgetItems: data.budgetItems.filter((row) => hasAnyText(row, ['serviceType', 'supplierId', 'serviceId', 'description', 'note']) || safeNumber(row.netPrice) > 0).map((row) => cleanRow(row)),
    salesItems: data.salesItems.filter((row) => hasAnyText(row, ['serviceType', 'supplierId', 'serviceId', 'description', 'note']) || lineRevenue(row) > 0).map((row) => cleanRow(row)),
    operationItems: data.operationItems.filter((row) => hasAnyText(row, ['serviceType', 'supplierId', 'serviceId', 'bookingCode', 'note']) || lineCost(row) > 0).map((row) => cleanRow(row)),
    members: data.members.filter((row) => hasAnyText(row, ['fullName', 'phone', 'email', 'identityNumber'])).map((row) => cleanRow(row)),
    itineraries: data.itineraries.filter((row) => hasAnyText(row, ['title', 'content', 'destination', 'meals', 'hotel', 'restaurant', 'services', 'note'])).map((row) => cleanRow(row)),
    profitShares: data.profitShares.filter((row) => hasAnyText(row, ['staffName'])).map((row) => cleanRow(row)),
    handoverItems: data.handoverItems.filter((row) => hasAnyText(row, ['itemName', 'note'])).map((row) => cleanRow(row)),
    surveyQuestions: data.surveyQuestions.filter((row) => hasAnyText(row, ['question', 'note'])).map((row) => cleanRow(row)),
    terms: data.terms.filter((row) => hasAnyText(row, ['terms', 'notes'])).map((row) => cleanRow(row)),
  }, editing);
}

export default function OrdersClient({ type, config, initialOrders, initialHotelSuppliers }: { type: OrderRouteType; config: OrderConfig; initialOrders: OrderSummary[]; initialHotelSuppliers: HotelSupplierOption[] }) {
  const { can, permissionsReady } = usePermissions();
  const [orders, setOrders] = useState(initialOrders);
  const [hotelSuppliers, setHotelSuppliers] = useState(initialHotelSuppliers);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [bookingApproval, setBookingApproval] = useState<BookingApprovalInfo>({});
  const [originalStatus, setOriginalStatus] = useState('');
  const [activeStep, setActiveStep] = useState(0);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [bucket, setBucket] = useState<OrderListBucket>('');
  const [summary, setSummary] = useState<OrderListSummary | null>(null);
  const isGroupFlight = type === 'group-flights';
  const isFlightOrder = type === 'flight-orders' || isGroupFlight;
  const [message, setMessage] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [financeOrder, setFinanceOrder] = useState<OrderFinanceOrder | null>(null);
  const [holdOrder, setHoldOrder] = useState<HoldGroupOrder | null>(null);
  const { register, control, handleSubmit, reset, setValue, getValues, formState: { isSubmitting, isDirty } } = useForm<OrderForm>({ resolver: zodResolver(orderSchema) as any, defaultValues: makeDefaultValues(), shouldUnregister: false });
  const values = useWatch({ control });
  const hotelServices = useMemo(() => flattenHotelServiceOptions(hotelSuppliers), [hotelSuppliers]);
  const arrays = {
    guides: useFieldArray({ control, name: 'guides', keyName: 'fieldId' }),
    salesItems: useFieldArray({ control, name: 'salesItems', keyName: 'fieldId' }),
    operationItems: useFieldArray({ control, name: 'operationItems', keyName: 'fieldId' }),
    budgetItems: useFieldArray({ control, name: 'budgetItems', keyName: 'fieldId' }),
    members: useFieldArray({ control, name: 'members', keyName: 'fieldId' }),
    itineraries: useFieldArray({ control, name: 'itineraries', keyName: 'fieldId' }),
    profitShares: useFieldArray({ control, name: 'profitShares', keyName: 'fieldId' }),
    handoverItems: useFieldArray({ control, name: 'handoverItems', keyName: 'fieldId' }),
    surveyQuestions: useFieldArray({ control, name: 'surveyQuestions', keyName: 'fieldId' }),
    terms: useFieldArray({ control, name: 'terms', keyName: 'fieldId' }),
  };
  const totals = useMemo(() => {
    // FIT hold groups add their amounts to revenue on the server; mirror that here.
    const groupRevenue = (holdOrder?.holdGroups || []).filter((group) => ['HOLDING', 'DEPOSITED', 'CONFIRMED'].includes(group.status)).reduce((sum, group) => sum + safeNumber(group.amount), 0);
    const revenue = (values.salesItems || []).reduce((sum, item) => sum + lineRevenue(item), 0) + groupRevenue;
    const cost = (values.operationItems || []).reduce((sum, item) => sum + lineCost(item), 0);
    return { revenue, cost, profit: revenue - cost, remainRevenue: Math.max(0, revenue - safeNumber(values.paidAmount)), remainCost: Math.max(0, cost - safeNumber(values.paidCost)), seatsLeft: safeNumber(values.seatTotal) - safeNumber(values.seatSold) - safeNumber(values.seatHeld) };
  }, [values, holdOrder]);
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return orders;
    return orders.filter((item) => [item.systemCode, item.tourCode, item.name, item.customerName, item.customerPhone].filter(Boolean).some((value) => String(value).toLowerCase().includes(term)));
  }, [orders, query]);
  const currentStatus = String(values.status || '');
  const isHotelBooking = type === 'hotel-bookings';
  const isFitTour = type === 'fit-tours';
  const isVisaOrder = type === 'visas';
  const showBookingInfo = isHotelBooking ? activeStep === 0 : activeStep === 1;
  const showHotelPricing = isHotelBooking && activeStep === 1;
  const showMembers = isHotelBooking ? activeStep === 2 : activeStep === 1;
  const showTerms = isHotelBooking ? activeStep === 3 : activeStep === 5;
  const showSurvey = isHotelBooking ? activeStep === 4 : activeStep === 5;
  const canViewOrders = can('order.view') || can('order.manage');
  const canManageOrders = can('order.manage');
  const canChangeStatus = can('order.status.update');
  const canEdit = canManageOrders && !isSubmitting && !['SETTLED', 'CANCELLED'].includes(currentStatus);
  const pickerData = useOrderPickerData(formOpen && canViewOrders);
  const budgetTotal = useMemo(() => (values.budgetItems ?? []).reduce((sum, row) => sum + safeNumber(row?.quantity ?? 1) * safeNumber(row?.serviceCount ?? 1) * safeNumber(row?.netPrice) * (1 + safeNumber(row?.vat) / 100), 0), [values.budgetItems]);
  function copyBudgetToOperation() {
    const rows = (values.budgetItems ?? []).filter((row) => row && (text(row.supplierId) || text(row.serviceType) || text(row.description) || safeNumber(row.netPrice) > 0));
    if (!rows.length) {
      setMessage('Chưa có dòng dự trù để chuyển.');
      return;
    }
    const existing = (values.operationItems ?? []).filter((row) => row && (text(row.supplierId) || text(row.serviceType) || safeNumber(row.netPrice) > 0));
    if (existing.length && typeof window !== 'undefined' && !window.confirm(`Phần điều hành đã có ${existing.length} dòng. Thêm ${rows.length} dòng dự trù vào cuối?`)) return;
    if (!existing.length) arrays.operationItems.replace([]);
    for (const row of rows) {
      arrays.operationItems.append({ ...emptyOperation, serviceType: text(row.serviceType) || text(row.description), supplierId: text(row.supplierId), serviceId: text(row.serviceId), quantity: safeNumber(row.quantity ?? 1) * safeNumber(row.serviceCount ?? 1), netPrice: safeNumber(row.netPrice), vat: safeNumber(row.vat), note: text(row.note) } as any);
    }
    setMessage(`Đã chuyển ${rows.length} dòng dự trù sang Điều hành dịch vụ. Kiểm tra rồi bấm Lưu.`);
  }
  const canUseOrderAction = Boolean(editingId) && !isSubmitting;
  const canSettle = canUseOrderAction && can('order.settle') && !['SETTLED', 'CANCELLED'].includes(currentStatus);
  const canUnlock = canUseOrderAction && can('order.unlock') && currentStatus === 'SETTLED';
  const lastStep = Math.max(0, config.steps.length - 1);
  const table = useReactTable({
    data: filtered,
    columns: useMemo(() => {
      const helper = createColumnHelper<OrderSummary>();
      if (isVisaOrder) return [helper.display({ id: 'code', header: 'Mã hệ thống', cell: ({ row }) => row.original.systemCode }), helper.accessor('name', { header: 'Tên đơn' }), helper.display({ id: 'customer', header: 'Khách hàng', cell: ({ row }) => row.original.customerName || '-' }), helper.display({ id: 'bookingDate', header: 'Ngày nhận', cell: ({ row }) => dateOnly(row.original.bookingDate) || '-' }), helper.display({ id: 'revenue', header: 'Phần thu', cell: ({ row }) => money(row.original.totalRevenue) }), helper.display({ id: 'cost', header: 'Phần chi', cell: ({ row }) => money(row.original.totalCost) }), helper.accessor('profit', { header: 'Lợi nhuận', cell: (info) => money(info.getValue()) }), helper.display({ id: 'visaSubmittedAt', header: 'Ngày nộp/lăn tay', cell: ({ row }) => dateOnly(row.original.visaSubmittedAt) || '-' }), helper.display({ id: 'visaProcessingDays', header: 'TG xét duyệt', cell: ({ row }) => row.original.visaProcessingDays ? row.original.visaProcessingDays + ' ngày' : '-' }), helper.display({ id: 'visaReturnDate', header: 'Ngày trả', cell: ({ row }) => dateOnly(row.original.visaReturnDate) || '-' }), helper.display({ id: 'visaStatus', header: 'Trạng thái visa', cell: ({ row }) => <span className={statusClass(row.original.visaStatus || '')}>{viStatus(row.original.visaStatus)}</span> }), helper.display({ id: 'commissionStatus', header: 'Chốt hoa hồng', cell: ({ row }) => viStatus(row.original.commissionStatus) }), helper.display({ id: 'actions', header: 'Thao tác', cell: ({ row }) => <button type="button" onClick={() => loadOrder(row.original.id)}>Xem</button> })];
      if (isFlightOrder) return [helper.display({ id: 'code', header: 'Mã đơn', cell: ({ row }) => row.original.systemCode }), helper.accessor('name', { header: 'Đơn hàng' }), helper.display({ id: 'holdCode', header: 'Mã PNR', cell: ({ row }) => row.original.holdCode || '-' }), helper.display({ id: 'dates', header: 'Lịch khởi hành', cell: ({ row }) => dateOnly(row.original.startDate) + ' → ' + dateOnly(row.original.endDate) }), ...(isGroupFlight ? [helper.display({ id: 'airline', header: 'Hãng / ghế', cell: ({ row }) => `${row.original.airline || '-'} · ${row.original._count?.members ?? 0}/${row.original.seatTotal ?? 0} tên` }), helper.display({ id: 'nextDeadline', header: 'Hạn kế tiếp', cell: ({ row }) => { const next = nextGroupFlightDeadline(groupFlightSteps({ ...row.original, named: row.original._count?.members ?? 0 })); return next ? <span className={`groupFlightDue groupFlightDue-${next.state}`}>{groupFlightDeadlineText(next)}</span> : '-'; } })] : [helper.display({ id: 'ticketType', header: 'Loại vé', cell: ({ row }: { row: { original: OrderSummary } }) => row.original.ticketType || '-' })]), helper.display({ id: 'customer', header: 'Khách hàng', cell: ({ row }) => row.original.customerName || '-' }), helper.display({ id: 'revenue', header: 'Phần thu', cell: ({ row }) => money(row.original.totalRevenue) }), helper.display({ id: 'cost', header: 'Phần chi', cell: ({ row }) => money(row.original.totalCost) }), helper.accessor('profit', { header: 'Lợi nhuận', cell: (info) => money(info.getValue()) }), helper.display({ id: 'ticketStatus', header: 'Trạng thái vé', cell: ({ row }) => <span className={statusClass(row.original.ticketStatus || '')}>{viStatus(row.original.ticketStatus)}</span> }), helper.display({ id: 'commissionStatus', header: 'Chốt hoa hồng', cell: ({ row }) => viStatus(row.original.commissionStatus) }), helper.display({ id: 'actions', header: 'Thao tác', cell: ({ row }) => <button type="button" onClick={() => loadOrder(row.original.id)}>Xem</button> })];
      return [
        helper.display({ id: 'code', header: 'Mã đơn', cell: ({ row }) => <div className="orderCellStack"><strong>{row.original.systemCode}</strong><span className="mutedText">{row.original.tourCode || '-'}</span></div> }),
        helper.accessor('name', { header: config.nameLabel, cell: (info) => <strong>{info.getValue()}</strong> }),
        helper.display({ id: 'dates', header: 'Lịch trình', cell: ({ row }) => <span>Đi: {dateOnly(row.original.startDate) || '-'}<br />Về: {dateOnly(row.original.endDate) || '-'}</span> }),
        helper.display({ id: 'customer', header: 'Khách hàng', cell: ({ row }) => <span>{row.original.customerName || '-'}<br />{row.original.customerPhone || '-'}</span> }),
        helper.display({ id: 'revenue', header: 'Phần thu', cell: ({ row }) => <span>Tổng: {money(row.original.totalRevenue)}<br />Còn thu: {money(row.original.remainingRevenue)}</span> }),
        helper.display({ id: 'cost', header: 'Phần chi', cell: ({ row }) => <span>Tổng: {money(row.original.totalCost)}<br />Còn chi: {money(row.original.remainingCost)}</span> }),
        helper.accessor('profit', { header: 'Lợi nhuận', cell: (info) => money(info.getValue()) }),
        helper.accessor('status', { header: 'Trạng thái', cell: (info) => <span className={statusClass(info.getValue())}>{viStatus(info.getValue())}</span> }),
        ...(isHotelBooking ? [helper.display({ id: 'bookingApproval', header: 'Duyệt booking', cell: ({ row }) => <span>{row.original.bookingApprovalStatus === 'APPROVED' ? 'Đã duyệt' : row.original.bookingApprovalStatus === 'REJECTED' ? 'Từ chối' : row.original.bookingApprovalStatus === 'PENDING' ? 'Chờ duyệt' : '-'}<br /><span className="mutedText">{row.original.hotelStage ? HOTEL_STAGE_LABELS[row.original.hotelStage] : ''}</span></span> })] : []),
        helper.display({ id: 'actions', header: 'Thao tác', cell: ({ row }) => <button type="button" className="secondaryButton iconTextButton" disabled={!canViewOrders} onClick={() => loadOrder(row.original.id)}><Pencil size={15} /> Sửa</button> }),
      ];
    }, [config.nameLabel, canViewOrders, isHotelBooking]),
    getCoreRowModel: getCoreRowModel(),
  });
  const orderListColumnCount = table.getVisibleLeafColumns().length;
  const searchParams = useSearchParams();
  const openId = searchParams.get('open');
  const [openedFromQuery, setOpenedFromQuery] = useState(false);
  useEffect(() => {
    if (!permissionsReady || !canViewOrders || !openId || openedFromQuery) return;
    setOpenedFromQuery(true);
    void loadOrder(openId);
  }, [permissionsReady, canViewOrders, openId, openedFromQuery]);
  useEffect(() => {
    if (!permissionsReady || canViewOrders) return;
    setOrders([]);
    setEditingId(null);
    setOriginalStatus('');
    setActiveStep(0);
    setQuery('');
    setMessage('');
    setFormOpen(false);
    setFinanceOrder(null); setHoldOrder(null);
    reset(makeDefaultValues());
  }, [permissionsReady, canViewOrders, reset]);
  useEffect(() => { if (permissionsReady && canViewOrders && (isVisaOrder || isFlightOrder)) void reload(query); }, [statusFilter]);
  useEffect(() => { if (permissionsReady && canViewOrders) void reload(query); }, [bucket, permissionsReady, canViewOrders]);
    async function reload(search = '') {
    if (!permissionsReady || !canViewOrders) {
      setOrders([]);
      setMessage('B\u1ea1n kh\u00f4ng c\u00f3 quy\u1ec1n xem \u0111\u01a1n h\u00e0ng.');
      return;
    }
    const params = new URLSearchParams();
    params.set('take', '100');
    if (search.trim()) params.set('search', search.trim());
    if (isVisaOrder && statusFilter) params.set('visaStatus', statusFilter);
    if (isFlightOrder && statusFilter) params.set('ticketStatus', statusFilter);
    const summaryQuery = params.toString();
    if (bucket) params.set('bucket', bucket);
    const suffix = `?${params.toString()}`;
    const [response, summaryResponse] = await Promise.all([
      authFetch(`${browserApiBase()}/api/orders/${type}${suffix}`, { cache: 'no-store', headers: authHeaders() }),
      authFetch(`${browserApiBase()}/api/orders/${type}/summary?${summaryQuery}`, { cache: 'no-store', headers: authHeaders() }).catch(() => null),
    ]);
    if (response.ok) setOrders(await response.json());
    if (summaryResponse?.ok) setSummary(await summaryResponse.json());
  }
  async function loadOrder(id: string) {
    if (!permissionsReady || !canViewOrders) {
      setMessage('B\u1ea1n kh\u00f4ng c\u00f3 quy\u1ec1n xem chi ti\u1ebft \u0111\u01a1n h\u00e0ng.');
      return;
    }
    setMessage('');
    const response = await authFetch(`${browserApiBase()}/api/orders/${type}/${id}`, { cache: 'no-store', headers: authHeaders() });
    if (!response.ok) {
      setMessage(`Không tải được đơn hàng: ${await apiMessage(response)}`);
      return;
    }
    const order = await response.json();
    setFinanceOrder(order as OrderFinanceOrder);
    setHoldOrder(order as HoldGroupOrder);
    setEditingId(id);
    setOriginalStatus(String(order.status || ''));
    setActiveStep(0);
    setFormOpen(true);
    if (isHotelBooking) setHotelSuppliers((current) => mergePersistedHotelOptions(current, order));
    reset(mapOrderToForm(order)); setBookingApproval(pickBookingApproval(order));
  }
  function onInvalid(errors: Record<string, unknown>) {
    // Errors nest for row arrays (salesItems[0].quantity), so search depth-first for the first message.
    const firstMessage = (node: unknown): string | undefined => {
      if (!node || typeof node !== 'object') return undefined;
      const message = (node as { message?: unknown }).message;
      if (typeof message === 'string' && message) return message;
      for (const child of Object.values(node)) { const found = firstMessage(child); if (found) return found; }
      return undefined;
    };
    setMessage(`Chưa lưu được: ${firstMessage(errors) || 'dữ liệu trong form chưa hợp lệ'}.`);
  }
  async function onSubmit(data: OrderForm) {
    if (!canManageOrders) {
      setMessage('B\u1ea1n kh\u00f4ng c\u00f3 quy\u1ec1n t\u1ea1o ho\u1eb7c c\u1eadp nh\u1eadt \u0111\u01a1n h\u00e0ng.');
      return;
    }
    if (data.endDate && data.startDate && new Date(data.endDate) < new Date(data.startDate)) {
      setMessage('Ngày về không được trước ngày đi.');
      return;
    }
    const payload = buildPayload(data, Boolean(editingId));
    const requestedStatus = String(data.status || '');
    const response = await authFetch(`${browserApiBase()}/api/orders/${type}${editingId ? `/${editingId}` : ''}`, { method: editingId ? 'PUT' : 'POST', headers: authJsonHeaders(), body: JSON.stringify(editingId ? stripLifecycleStatusForUpdate(payload) : payload) });
    if (!response.ok) {
      setMessage(`Không lưu được đơn hàng: ${await apiMessage(response)}`);
      return;
    }
    let saved = await response.json();
    if (editingId && requestedStatus && requestedStatus !== originalStatus) {
      try {
        saved = await updateOrderStatus(requestedStatus);
      } catch (error) {
        setMessage(error instanceof Error ? error.message : 'Kh\u00f4ng \u0111\u1ed5i \u0111\u01b0\u1ee3c tr\u1ea1ng th\u00e1i.');
        return;
      }
    }
    setMessage(editingId ? '\u0110\u00e3 c\u1eadp nh\u1eadt \u0111\u01a1n h\u00e0ng.' : '\u0110\u00e3 t\u1ea1o \u0111\u01a1n h\u00e0ng.');
    setEditingId(saved.id || null);
    setOriginalStatus(String(saved.status || requestedStatus || ''));
    reset(mapOrderToForm(saved)); setBookingApproval(pickBookingApproval(saved));
    setFinanceOrder(null); setHoldOrder(null);
    setFormOpen(false);
    await reload(query);
  }
  async function updateOrderStatus(status: string) {
    if (!editingId) throw new Error('Kh\u00f4ng \u0111\u1ed5i \u0111\u01b0\u1ee3c tr\u1ea1ng th\u00e1i: thi\u1ebfu ID \u0111\u01a1n h\u00e0ng.');
    const response = await authFetch(`${browserApiBase()}/api/orders/${type}/${editingId}/status`, { method: 'PATCH', headers: authJsonHeaders(), body: JSON.stringify({ status }) });
    if (!response.ok) throw new Error(`Kh\u00f4ng \u0111\u1ed5i \u0111\u01b0\u1ee3c tr\u1ea1ng th\u00e1i: ${await apiMessage(response)}`);
    return response.json();
  }
  async function action(path: 'copy' | 'settle') {
    if (path === 'copy' && !canManageOrders) {
      setMessage('B\u1ea1n kh\u00f4ng c\u00f3 quy\u1ec1n sao ch\u00e9p \u0111\u01a1n h\u00e0ng.');
      return;
    }
    if (!editingId) return;
    if (path === 'settle' && !confirmSensitiveOrderAction(path)) return;
    const response = await authFetch(`${browserApiBase()}/api/orders/${type}/${editingId}/${path}`, { method: 'POST', headers: authHeaders() });
    if (!response.ok) {
      setMessage(`Không thể ${path === 'copy' ? 'sao chép' : 'chốt quyết toán'}: ${await apiMessage(response)}`);
      return;
    }
    const updated = await response.json();
    setMessage(path === 'copy' ? 'Đã sao chép đơn hàng.' : 'Đã chốt quyết toán.');
    if (path === 'copy') {
      setEditingId(updated.id);
      setFinanceOrder(null); setHoldOrder(null);
    }
    setOriginalStatus(String(updated.status || ''));
    reset(mapOrderToForm(updated)); setBookingApproval(pickBookingApproval(updated));
    await reload(query);
  }
  async function unlockSettlement() {
    if (!editingId) return;
    if (!confirmSensitiveOrderAction('unlock')) return;
    const response = await authFetch(`${browserApiBase()}/api/orders/${type}/${editingId}/unlock`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ actor: 'Operator', reason: 'Mở khóa từ màn hình đơn hàng' }) });
    if (!response.ok) {
      setMessage(`Không mở khóa được: ${await apiMessage(response)}`);
      return;
    }
    const updated = await response.json();
    setMessage('Đã mở khóa quyết toán.');
    reset(mapOrderToForm(updated)); setBookingApproval(pickBookingApproval(updated));
    await reload(query);
  }
  function applyHoldGroupChange(updated: HoldGroupOrder & Record<string, unknown>) {
    setHoldOrder(updated);
    setFinanceOrder(updated as unknown as OrderFinanceOrder);
    setValue('seatHeld', safeNumber(updated.seatHeld));
    setValue('seatSold', safeNumber(updated.seatSold));
  }
  function closeForm() { setBookingApproval({}); setEditingId(null); setOriginalStatus(''); setFinanceOrder(null); setHoldOrder(null); setFormOpen(false); setMessage(''); if (isHotelBooking) setHotelSuppliers(initialHotelSuppliers); reset(makeDefaultValues()); }
  function openCreate() { if (!canManageOrders) { setMessage('B\u1ea1n kh\u00f4ng c\u00f3 quy\u1ec1n t\u1ea1o \u0111\u01a1n h\u00e0ng.'); return; } setEditingId(null); setBookingApproval({}); setOriginalStatus(''); setFinanceOrder(null); setHoldOrder(null); setActiveStep(0); setMessage(''); if (isHotelBooking) setHotelSuppliers(initialHotelSuppliers); reset(makeDefaultValues()); setFormOpen(true); void prefillDefaultTerms(); }
  /** New order: put the default terms of this order type (Cấu hình công ty → Điều khoản mặc định) into the terms rows. */
  async function prefillDefaultTerms() {
    try {
      const response = await authFetch(`${browserApiBase()}/api/settings/order-terms/${type}`, { cache: 'no-store', headers: authHeaders() });
      if (!response.ok) return;
      const rows = await response.json();
      if (!Array.isArray(rows) || !rows.length) return;
      const current = getValues('terms');
      if (current.some((row) => hasAnyText(row, ['terms', 'notes']))) return;
      arrays.terms.replace(rows.map((row: { language?: string; terms?: string; notes?: string }) => ({ id: '', language: row.language || 'VN', terms: row.terms || '', notes: row.notes || '' })));
    } catch {
      // Defaults are a convenience; the form still works without them.
    }
  }
  return (
    <OrderPickerContext.Provider value={pickerData}>
    <HoldGroupOptionsContext.Provider value={holdOrder?.holdGroups || []}>
    <div className="orderPage">
      <PermissionNotice allowed={!permissionsReady || canViewOrders} label="xem v\u00e0 qu\u1ea3n l\u00fd \u0111\u01a1n h\u00e0ng" />
      {canViewOrders ? (
        <>
      {formOpen ? <div className="modalOverlay" role="dialog" aria-modal="true"><div className="modalPanel modalPanelWide tourWorkflowModal"><form onSubmit={handleSubmit(onSubmit, onInvalid)} className="orderForm">
        <section className="fitToolbar">
          <div className="fitSteps" role="tablist" aria-label="Các bước tạo đơn">
            {config.steps.map((step, index) => (
              <button
                type="button"
                key={step}
                role="tab"
                aria-selected={activeStep === index}
                className={activeStep === index ? 'active' : ''}
                onClick={() => setActiveStep(index)}
              >
                <span>{index + 1}.</span>{step}
              </button>
            ))}
          </div>
          <div className="fitActions"><strong>{config.title}</strong><span role="status" aria-live="polite" aria-atomic="true">{message || stepDescriptions[activeStep] || 'Hệ thống tính lại thu, chi và lợi nhuận trước khi lưu.'}</span></div>
        </section>
        <section className="orderWorkArea">
          <div className="orderMain">
            <section className="panel">
              <div className="sectionHeader"><h2>{config.steps[activeStep] || 'Thông tin đơn hàng'}</h2><span>{config.shortTitle}</span></div>
              <div className="orderFormSections">
                {activeStep === 0 ? <fieldset><legend>Số lượng / giá trị</legend><div className="quoteFormGrid">
                  <label>Người lớn<input type="number" min={0} {...register('adultQty')} /></label><label>Trẻ em<input type="number" min={0} {...register('childQty')} /></label><label>Em bé<input type="number" min={0} {...register('infantQty')} /></label><label>Số lượng<input type="number" min={0} {...register('quantity')} /></label><label>Tổng chỗ<input type="number" min={0} {...register('seatTotal')} /></label><label>Đã giữ<input type="number" min={0} {...register('seatHeld')} /></label><label>Đã bán<input type="number" min={0} {...register('seatSold')} /></label><label>Giá công khai / khách<input type="number" min={0} placeholder="Để trống: hiện Liên hệ" {...register('publicPrice')} /></label><label style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 8 }}><input type="checkbox" style={{ width: "auto" }} {...register('publicSchedule')} /> Hiện trên lịch khởi hành công khai</label><label>Đã thu (theo phiếu thu đã duyệt)<input type="number" readOnly title="Tự cập nhật khi phiếu thu được duyệt" {...register('paidAmount')} /></label><label>Đã chi (theo phiếu chi đã duyệt)<input type="number" readOnly title="Tự cập nhật khi phiếu chi được duyệt" {...register('paidCost')} /></label><label>Hoa hồng<input type="number" {...register('commission')} /></label>
                </div></fieldset> : null}
                {activeStep === 0 && isFlightOrder ? <fieldset><legend>{isGroupFlight ? 'Vé đoàn với hãng' : 'Vé'}</legend><div className="quoteFormGrid">
                  {isGroupFlight ? <><label>Hãng bay<input {...register('airline')} placeholder="VD: Vietnam Airlines" /></label><label>Tiền cọc hãng<input type="number" min={0} {...register('depositAmount')} /></label><label>Hạn đặt cọc<input type="date" {...register('depositDeadline')} /></label><label>Hạn điền tên<input type="date" {...register('nameDeadline')} /></label><label>Hạn xuất vé<input type="date" {...register('ticketDeadline')} /></label></> : null}
                  <label>Loại vé<input {...register('ticketType')} placeholder="VD: Phổ thông, Thương gia" /></label><label>Trạng thái vé<select {...register('ticketStatus')}>{['HOLDING', 'ISSUED', 'CHANGED', 'REFUNDED', 'CANCELLED'].map((status) => <option key={status} value={status}>{viStatus(status)}</option>)}</select></label>
                </div>{isGroupFlight ? <GroupFlightProgress steps={groupFlightSteps({ seatTotal: values.seatTotal, depositAmount: values.depositAmount, paidCost: values.paidCost, depositDeadline: values.depositDeadline || null, nameDeadline: values.nameDeadline || null, ticketDeadline: values.ticketDeadline || null, ticketStatus: values.ticketStatus, named: (values.members ?? []).filter((row) => text(row?.fullName)).length, ticketed: (values.members ?? []).filter((row) => text(row?.fullName) && text(row?.ticketNumber)).length })} /> : null}</fieldset> : null}
                {showBookingInfo ? <>
                  <fieldset><legend>Thông tin chung</legend><div className="quoteFormGrid">
                    <label>Mã hệ thống<input {...register('systemCode')} placeholder={editingId ? '' : 'Để trống để tự sinh theo cấu hình'} /></label><label>{config.codeLabel}<input {...register('tourCode')} /></label><label>Mã giữ chỗ<input {...register('holdCode')} /></label><label>{config.nameLabel}<input required {...register('name')} /></label><label>Tuyến / hành trình<input {...register('route')} /></label><label>Thị trường<input {...register('marketGroup')} /></label>
                    <label>Ngày đặt<input type="date" {...register('bookingDate')} /></label><label>Ngày thanh toán<input type="date" {...register('paymentDate')} /></label><label>Ngày đi / check-in<input type="date" {...register('startDate')} /></label><label>Ngày về / check-out<input type="date" {...register('endDate')} /></label><label>Trạng thái<select disabled={Boolean(editingId) && !canChangeStatus} {...register('status')}>{(editingId ? statusOptions : ['DRAFT', 'UPCOMING']).map((status) => <option key={status} value={status}>{viStatus(status)}</option>)}</select></label><label>Chi nhánh<input {...register('branch')} /></label>
                  </div></fieldset>
                  <fieldset><legend>Khách hàng</legend><div className="quoteFormGrid">
                    <CustomerPicker customerId={values.customerId ?? ''} canCreate={can('customer.manage')} onMessage={setMessage} fields={{ customerName: values.customerName ?? '', customerPhone: values.customerPhone ?? '', customerEmail: values.customerEmail ?? '', customerAddress: values.customerAddress ?? '' }} onPick={(customer) => {
                      setValue('customerId', customer?.id ?? '', { shouldDirty: true });
                      if (!customer) return;
                      setValue('customerName', customer.fullName, { shouldDirty: true });
                      setValue('customerPhone', customer.phone ?? '', { shouldDirty: true });
                      setValue('customerEmail', customer.email ?? '', { shouldDirty: true });
                      setValue('customerAddress', customer.address ?? '', { shouldDirty: true });
                      setValue('customerType', customer.type?.name ?? customer.kind ?? '', { shouldDirty: true });
                    }} />
                    <label>Họ tên khách<input {...register('customerName')} /></label><label>Loại khách<input {...register('customerType')} /></label><label>Số điện thoại<input {...register('customerPhone')} /></label><label>Email<input type="email" {...register('customerEmail')} /></label><label>Địa chỉ<input {...register('customerAddress')} /></label><label>Đại lý<input {...register('agencyName')} /></label><label>Cộng tác viên<input {...register('collaborator')} /></label><label>Nhân viên điều hành<StaffSelect value={values.operatorOwner ?? ''} onChange={(name) => setValue('operatorOwner', name, { shouldDirty: true })} /></label>
                  </div></fieldset>
                </> : null}
                {(isHotelBooking ? showBookingInfo : activeStep === 3) ? <fieldset><legend>Điều hành</legend><div className="quoteFormGrid">
                  {isHotelBooking ? <label>Giai đoạn booking<select {...register('hotelStage')}><option value="">Quỹ ôm (mặc định)</option>{Object.entries(HOTEL_STAGE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label> : null}<label>Hạng phòng<input {...register('roomClass')} /></label><label>Gói dịch vụ<input {...register('servicePackage')} /></label><label>Phương tiện<input {...register('transportType')} /></label><label>Điểm đón<input {...register('pickupPoint')} /></label><label>Điểm trả<input {...register('dropoffPoint')} /></label><label>Hạn nhận<input type="datetime-local" {...register('receiveDeadline')} /></label><label>Hạn đóng<input type="datetime-local" {...register('closeDeadline')} /></label><label className="span2">Ghi chú<textarea rows={2} {...register('note')} /></label>
                </div></fieldset> : null}
                {!isHotelBooking && activeStep === 4 ? <fieldset><legend>Yêu cầu bàn giao</legend><div className="quoteFormGrid">
                  <label className="span2">Nội dung bàn giao<textarea rows={5} {...register('handoverRequest')} /></label>
                </div></fieldset> : null}
                {showSurvey && editingId ? <OrderSurveyLink orderId={editingId} canManage={canManageOrders} /> : null}
                {showSurvey ? <fieldset><legend>Mô tả đánh giá</legend><div className="quoteFormGrid">
                  <label className="span2">Mô tả chung<textarea rows={4} {...register('surveyDescription')} /></label>
                </div></fieldset> : null}
              </div>
            </section>
            {!isHotelBooking && activeStep === 0 ? <Rows title="Dịch vụ sales / phần thu" name="salesItems" register={register} fieldArray={arrays.salesItems} emptyRow={emptySales} columns={[['serviceType','Loại dịch vụ'],['description','Diễn giải'],['quantity','Số lượng','number'],['serviceCount','Số lượt','number'],['unitPrice','Đơn giá','number'],['vat','VAT (%)','number'],['note','Ghi chú']]} /> : null}
            {showHotelPricing ? <>
              <Rows title="Phòng bán / phần thu" name="salesItems" register={register} setValue={setValue} fieldArray={arrays.salesItems} emptyRow={emptySales} rows={values.salesItems} hotelSuppliers={hotelSuppliers} hotelServices={hotelServices} orderStartDate={values.startDate} columns={[['supplierId','Khách sạn','supplier'],['serviceId','Loại phòng','hotelService'],['quantity','Số lượng','number'],['serviceCount','Số lượt','number'],['unitPrice','Đơn giá','number'],['vat','VAT (%)','number'],['note','Ghi chú']]} />
              <Rows title="Phòng đặt / phần chi" name="operationItems" register={register} setValue={setValue} fieldArray={arrays.operationItems} emptyRow={emptyOperation} rows={values.operationItems} hotelSuppliers={hotelSuppliers} hotelServices={hotelServices} orderStartDate={values.startDate} columns={[['supplierId','Khách sạn','supplier'],['serviceId','Loại phòng','hotelService'],['bookingCode','Mã booking'],['serviceDate','Ngày sử dụng','date'],['quantity','Số lượng','number'],['netPrice','Giá NET','number'],['vat','VAT (%)','number'],['status','Trạng thái','status'],['note','Ghi chú']]} />
            </> : null}
            {!isHotelBooking && activeStep === 1 ? <Rows title="Lịch trình" name="itineraries" register={register} fieldArray={arrays.itineraries} emptyRow={{ id: '', dayNo: 1, title: '', content: '', period: '', destination: '', meals: '', hotel: '', restaurant: '', services: '', note: '' }} columns={[['dayNo','Ngày','number'],['title','Tiêu đề'],['content','Nội dung','textarea'],['destination','Điểm đến'],['meals','Bữa ăn'],['hotel','Khách sạn'],['restaurant','Nhà hàng'],['note','Ghi chú']]} /> : null}
            {showMembers ? <OrderGroupEmail apiBase={browserApiBase()} typePath={type} orderId={editingId} orderName={values.name ?? ''} members={values.members ?? []} dirty={isDirty} onSent={setMessage} /> : null}
            {showMembers ? <MemberIdScanner onAdd={(scanned) => {
              const current = getValues('members') || [];
              const blank = current.length === 1 && !hasAnyText(current[0], ['fullName', 'phone', 'email', 'identityNumber']);
              const rows = scanned.map((member) => ({ ...emptyMember, fullName: member.fullName, identityNumber: member.identityNumber, birthday: member.birthday, gender: member.gender, issuedDate: member.issuedDate, expiryDate: member.expiryDate, nationality: member.nationality, note: member.note }));
              if (blank) arrays.members.replace(rows);
              else arrays.members.append(rows);
            }} /> : null}
            {showMembers ? <Rows title="Thành viên / hành khách" name="members" register={register} fieldArray={arrays.members} emptyRow={emptyMember} columns={[['fullName','Họ tên'],['gender','Giới tính'],['birthday','Ngày sinh','date'],['phone','Số điện thoại'],['email','Email'],['identityNumber','CCCD / hộ chiếu'],['issuedDate','Ngày cấp','date'],['expiryDate','Hết hạn','date'],['nationality','Quốc tịch'],['passengerType','Loại khách','passengerType'],...(isFlightOrder ? [['ticketNumber','Số vé'] as RowColumn] : []),...(isFitTour && holdOrder?.holdGroups?.length ? [['holdGroupId','Nhóm','holdGroup'] as RowColumn] : [])]} /> : null}
            {showMembers ? <MemberExpiryWarning members={values.members} startDate={values.startDate} /> : null}
            {!isHotelBooking && activeStep === 2 ? <>
              <p className="muted orderBudgetHint">Dự trù chỉ để tham khảo khi tính giá, không cộng vào doanh thu, chi phí hay công nợ. Số chính thức nằm ở bước Điều hành dịch vụ.</p>
              <Rows title="Dự trù dịch vụ (tham khảo)" name="budgetItems" register={register} setValue={setValue} rows={values.budgetItems as any} fieldArray={arrays.budgetItems} emptyRow={emptyBudget} columns={[['supplierId','Nhà cung cấp','anySupplier'],['serviceId','Dịch vụ','anyService'],['serviceType','Loại dịch vụ'],['description','Diễn giải'],['quantity','Số lượng','number'],['serviceCount','Số lượt','number'],['netPrice','Giá NET','number'],['vat','VAT (%)','number'],['note','Ghi chú']]} />
              <div className="orderBudgetActions"><span>Tổng dự trù: <strong>{money(budgetTotal)}</strong></span><button type="button" className="secondaryButton" disabled={!canEdit} onClick={copyBudgetToOperation}>Chuyển dự trù sang điều hành</button></div>
            </> : null}
            {!isHotelBooking && activeStep === 3 ? <>
              <Rows title="Điều hành / phần chi" name="operationItems" register={register} setValue={setValue} rows={values.operationItems as any} fieldArray={arrays.operationItems} emptyRow={emptyOperation} columns={[['supplierId','Nhà cung cấp','anySupplier'],['serviceId','Dịch vụ','anyService'],['serviceType','Loại dịch vụ'],['bookingCode','Mã booking'],['serviceDate','Ngày sử dụng','date'],['quantity','Số lượng','number'],['netPrice','Giá NET','number'],['vat','VAT (%)','number'],['status','Trạng thái','status'],['note','Ghi chú']]} />
              <Rows title="Hướng dẫn viên" name="guides" register={register} setValue={setValue} rows={values.guides as any} fieldArray={arrays.guides} emptyRow={{ id: '', guideId: '', guideName: '', phone: '', language: '', note: '', advanceAmount: 0, collectedAmount: 0, spentAmount: 0, settlementStatus: '' }} columns={[['guideId','Chọn từ danh sách','guidePick'],['guideName','Hướng dẫn viên'],['phone','Số điện thoại'],['language','Ngôn ngữ'],['advanceAmount','Tạm ứng','number'],['collectedAmount','Thu hộ','number'],['spentAmount','Chi hộ','number'],['settlementStatus','Trả tour','guideSettlement'],['note','Ghi chú']]} /><GuideSettlementSummary guides={values.guides} />
            </> : null}
            {!isHotelBooking && activeStep === 4 ? <Rows title="Bàn giao" name="handoverItems" register={register} fieldArray={arrays.handoverItems} emptyRow={{ id: '', itemName: '', quantity: 1, note: '' }} columns={[['itemName','Tài liệu'],['quantity','Số lượng','number'],['note','Ghi chú']]} /> : null}
            {activeStep === lastStep ? <><Rows title="Phân chia lợi nhuận" name="profitShares" register={register} fieldArray={arrays.profitShares} emptyRow={{ id: '', staffName: '', percent: 0, note: '' }} columns={[['staffName','Nhân viên'],['percent','Tỷ lệ (%)','number'],['note','Ghi chú']]} /><ProfitShareSummary profit={totals.profit} shares={values.profitShares} /></> : null}
            {showSurvey ? <Rows title="Phiếu đánh giá dịch vụ" name="surveyQuestions" register={register} fieldArray={arrays.surveyQuestions} emptyRow={{ id: '', question: '', note: '' }} columns={[['question','Câu hỏi'],['note','Ghi chú']]} /> : null}
            {showTerms ? <Rows title="Điều khoản và lưu ý" name="terms" register={register} fieldArray={arrays.terms} emptyRow={{ id: '', language: 'VN', terms: '', notes: '' }} columns={[['language','Ngôn ngữ','language'],['terms','Điều khoản','textarea'],['notes','Lưu ý','textarea']]} /> : null}
          </div>
          <aside className="panel quoteSummaryBox">
            <h2>Tổng hợp đơn hàng</h2>
            <div className="summaryRows">{budgetTotal > 0 ? <div><span>Dự trù chi (tham khảo)</span><strong>{money(budgetTotal)}</strong></div> : null}<div><span>Tổng thu</span><strong>{money(totals.revenue)}</strong></div><div><span>Đã thu</span><strong>{money(values.paidAmount)}</strong></div><div><span>Còn thu</span><strong>{money(totals.remainRevenue)}</strong></div><div><span>Tổng chi</span><strong>{money(totals.cost)}</strong></div><div><span>Đã chi</span><strong>{money(values.paidCost)}</strong></div><div><span>Còn chi</span><strong>{money(totals.remainCost)}</strong></div><div><span>Lợi nhuận</span><strong>{money(totals.profit)}</strong></div><div><span>Số chỗ còn</span><strong>{totals.seatsLeft}</strong></div></div>
          </aside>
        </section>
        {isHotelBooking && editingId ? <HotelBookingApproval apiBase={browserApiBase()} typePath={type} orderId={editingId} info={bookingApproval} canApprove={can('order.booking.approve')} onChanged={(updated, note) => { setBookingApproval(pickBookingApproval(updated)); setMessage(note); }} /> : null}<div className="hotelFormActions"><button type="button" className="secondaryButton" disabled={activeStep === 0} onClick={() => setActiveStep((step) => Math.max(0, step - 1))}>Trước</button><button type="button" className="secondaryButton" disabled={activeStep >= lastStep} onClick={() => setActiveStep((step) => Math.min(lastStep, step + 1))}>Tiếp</button><button type="submit" disabled={!canEdit}><Save size={17}/> Lưu</button><OrderDocumentActions type={type} orderId={editingId} disabled={isSubmitting} onMessage={setMessage} /><OrderTourDocumentActions type={type} orderId={editingId} disabled={isSubmitting} onMessage={setMessage} /><button type="button" className="secondaryButton" disabled={!canUseOrderAction || !canManageOrders} onClick={() => action('copy')}><Copy size={17}/> Sao chép</button>{isFitTour && editingId && canManageOrders ? <><OrderBulkDepartures apiBase={browserApiBase()} typePath={type} orderId={editingId} disabled={isSubmitting || !canUseOrderAction} onDone={setMessage} /><OrderBulkPrice apiBase={browserApiBase()} typePath={type} orderId={editingId} disabled={isSubmitting || !canUseOrderAction} onDone={setMessage} /></> : null}<button type="button" className="secondaryButton" disabled={!canSettle} onClick={() => action('settle')}><Lock size={17}/> Chốt quyết toán</button><button type="button" className="secondaryButton" disabled={!canUnlock} onClick={unlockSettlement}><LockOpen size={17}/> Mở khóa</button><button type="button" className="dangerButton" onClick={closeForm}><X size={17}/> Đóng</button></div>
      </form>{isFitTour && holdOrder && editingId ? <OrderHoldGroupsPanel order={holdOrder} typePath={type} onChanged={applyHoldGroupChange} onReload={() => loadOrder(editingId)} /> : null}{financeOrder ? <OrderFinancePanel order={financeOrder} /> : null}{financeOrder ? <OrderInvoiceRequests order={financeOrder as unknown as InvoiceRequestOrder} /> : null}</div></div> : null}
      <section className="panel listPanel"><div className="sectionHeader orderListHeader"><h2>Danh sách {config.shortTitle}</h2><button type="button" className="secondaryButton iconTextButton" disabled={!canManageOrders} onClick={openCreate}><Plus size={16}/> Thêm mới</button>{(isVisaOrder || isFlightOrder) ? <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="">Tất cả trạng thái</option>{(isVisaOrder ? ['NEW','RECEIVED','PROCESSING','SUBMITTED','SUPPLEMENT_REQUIRED','AWAITING_RESULT','APPROVED','REJECTED','WITHDRAWN','CANCELLED'] : ['HOLDING','ISSUED','CHANGED','REFUNDED','CANCELLED']).map((status) => <option key={status} value={status}>{viStatus(status)}</option>)}</select> : null}<label className="searchBox"><Search size={16}/><input value={query} onChange={(event)=>setQuery(event.target.value)} placeholder="Tìm mã, tên, số điện thoại..." /></label></div><OrderListTabs value={bucket} summary={summary} onChange={setBucket} /><div className="fitTableWrap compactListTableWrap"><table className="fitTable orderListTable compactListTable"><thead>{table.getHeaderGroups().map((group)=><tr key={group.id}>{group.headers.map((header)=><th key={header.id}>{flexRender(header.column.columnDef.header,header.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map((row)=><tr key={row.id}>{row.getVisibleCells().map((cell)=><td key={cell.id}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>)}{table.getRowModel().rows.length === 0 ? <tr><td colSpan={orderListColumnCount} className="orderListEmptyCell"><div className="tableEmptyState">Không có đơn hàng phù hợp.</div></td></tr> : null}</tbody></table></div></section>
        </>
      ) : null}
    </div>
    </HoldGroupOptionsContext.Provider>
    </OrderPickerContext.Provider>
  );
}

type HotelPricingRow = Partial<OrderForm['salesItems'][number]> & Partial<OrderForm['operationItems'][number]>;

function Rows<T extends ArrayName>({ title, name, register, setValue, fieldArray, columns, emptyRow, rows = [], hotelSuppliers = [], hotelServices = [], orderStartDate = '' }: { title: string; name: T; register: UseFormRegister<OrderForm>; setValue?: UseFormSetValue<OrderForm>; fieldArray: UseFieldArrayReturn<OrderForm, T, 'fieldId'>; columns: RowColumn[]; emptyRow: Record<string, unknown>; rows?: HotelPricingRow[]; hotelSuppliers?: HotelSupplierOption[]; hotelServices?: HotelServiceOption[]; orderStartDate?: string }) {
  const table = useReactTable({ data: fieldArray.fields, columns: useMemo(() => { const helper = createColumnHelper<FieldArrayWithId<OrderForm, T, 'fieldId'>>(); return [helper.display({ id: 'stt', header: 'STT', cell: ({ row }) => row.index + 1 }), ...columns.map(([key,label,type]) => helper.display({ id: key, header: label, cell: ({ row }) => <Cell name={name} index={row.index} fieldKey={key} type={type} register={register} setValue={setValue} row={rows[row.index]} hotelSuppliers={hotelSuppliers} hotelServices={hotelServices} orderStartDate={orderStartDate} /> })), helper.display({ id: 'actions', header: 'Thao tác', cell: ({ row }) => <><input type="hidden" {...register(`${name}.${row.index}.id` as any)} /><button type="button" className="dangerButton iconButton" onClick={() => fieldArray.remove(row.index)} aria-label="Xóa dòng"><Trash2 size={15}/></button></> })]; }, [columns, fieldArray, hotelServices, hotelSuppliers, name, orderStartDate, register, rows, setValue]), getCoreRowModel: getCoreRowModel(), getRowId: (row) => String(row.fieldId) });
  return <section className="fitTableBlock"><div className="sectionHeader"><h2>{title}</h2><button type="button" className="secondaryButton" onClick={() => fieldArray.append({ ...emptyRow } as any)}><Plus size={16}/> Thêm dòng</button></div><div className="fitTableWrap"><table className="fitTable orderDynamicTable"><thead>{table.getHeaderGroups().map((group)=><tr key={group.id}>{group.headers.map((header)=><th key={header.id}>{flexRender(header.column.columnDef.header,header.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.map((row)=><tr key={row.id}>{row.getVisibleCells().map((cell)=><td key={cell.id}>{flexRender(cell.column.columnDef.cell,cell.getContext())}</td>)}</tr>)}</tbody></table></div></section>;
}

/** Còn lại HDV phải nộp về = tạm ứng + thu hộ - chi hộ (âm: công ty còn phải trả HDV). TourKit: bảng Hướng dẫn viên trong tour. */
export function guideBalance(row: { advanceAmount?: unknown; collectedAmount?: unknown; spentAmount?: unknown }) {
  return safeNumber(row.advanceAmount) + safeNumber(row.collectedAmount) - safeNumber(row.spentAmount);
}

/** Amount of profit each staff member gets; profit may be negative (a loss is split the same way). */
export function profitShareAmounts(profit: number, shares: Array<{ staffName?: string; percent?: unknown }> = []) {
  const rows = shares.filter((row) => String(row.staffName ?? '').trim()).map((row) => ({ staffName: String(row.staffName).trim(), percent: safeNumber(row.percent), amount: Math.round(profit * safeNumber(row.percent) / 100) }));
  const totalPercent = rows.reduce((sum, row) => sum + row.percent, 0);
  return { rows, totalPercent, remaining: Math.round(profit - rows.reduce((sum, row) => sum + row.amount, 0)) };
}

function ProfitShareSummary({ profit, shares = [] }: { profit: number; shares?: Array<{ staffName?: string; percent?: unknown }> }) {
  const { rows, totalPercent, remaining } = profitShareAmounts(profit, shares);
  if (!rows.length) return null;
  return <section className="fitTableBlock"><div className="sectionHeader"><h2>Số tiền mỗi người nhận (theo lợi nhuận hiện tại)</h2></div><div className="summaryRows">
    {rows.map((row, index) => <div key={index}><span>{row.staffName} ({row.percent}%)</span><strong>{money(row.amount)}</strong></div>)}
    <div><span>Chưa chia ({Math.round((100 - totalPercent) * 100) / 100}%)</span><strong>{money(remaining)}</strong></div>
    {totalPercent > 100 ? <p className="error">Tổng tỷ lệ đang là {totalPercent}%, không được quá 100%.</p> : null}
  </div></section>;
}

/** Most countries want a passport valid 6 months past arrival: list guests whose papers expire before departure + 6 months. */
export function expiringMembers(members: Array<{ fullName?: string; expiryDate?: string }> = [], startDate?: string) {
  if (!startDate) return [];
  const limit = new Date(`${startDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(limit.getTime())) return [];
  limit.setMonth(limit.getMonth() + 6);
  return members.filter((row) => row.fullName && row.expiryDate && new Date(`${row.expiryDate.slice(0, 10)}T00:00:00`) < limit);
}

function MemberExpiryWarning({ members = [], startDate }: { members?: Array<{ fullName?: string; expiryDate?: string }>; startDate?: string }) {
  const rows = expiringMembers(members, startDate);
  if (!rows.length) return null;
  return <div className="orderHoldGroupTotal" role="alert">Giấy tờ hết hạn trước ngày khởi hành + 6 tháng: {rows.map((row) => `${row.fullName} (${row.expiryDate?.slice(0, 10).split('-').reverse().join('/')})`).join(', ')}.</div>;
}

function GuideSettlementSummary({ guides = [] }: { guides?: Array<{ guideName?: string; advanceAmount?: unknown; collectedAmount?: unknown; spentAmount?: unknown; settlementStatus?: string }> }) {
  const rows = guides.filter((row) => row.guideName || safeNumber(row.advanceAmount) || safeNumber(row.collectedAmount) || safeNumber(row.spentAmount));
  if (!rows.some((row) => safeNumber(row.advanceAmount) || safeNumber(row.collectedAmount) || safeNumber(row.spentAmount))) return null;
  const open = rows.filter((row) => row.settlementStatus !== 'SETTLED');
  return (
    <div className="orderHoldGroupTotal" role="status">
      {rows.map((row, index) => {
        const balance = guideBalance(row);
        return <div key={index}><strong>{row.guideName || `HDV ${index + 1}`}</strong>: còn lại {balance >= 0 ? `HDV nộp về ${money(balance)} đ` : `công ty trả HDV ${money(-balance)} đ`}{row.settlementStatus === 'SETTLED' ? ' · đã trả tour' : ''}</div>;
      })}
      {open.length ? <div>{open.length} HDV chưa trả tour.</div> : <div>Tất cả HDV đã trả tour.</div>}
    </div>
  );
}

function numberInputProps(name: ArrayName, fieldKey: string) {
  if (fieldKey === 'dayNo') return { min: 1, step: 1 };
  return { min: 0, step: '0.01' };
}

function Cell<T extends ArrayName>({ name, index, fieldKey, type, register, setValue, row, hotelSuppliers = [], hotelServices = [], orderStartDate = '' }: { name: T; index: number; fieldKey: string; type?: RowColumn[2]; register: UseFormRegister<OrderForm>; setValue?: UseFormSetValue<OrderForm>; row?: HotelPricingRow; hotelSuppliers?: HotelSupplierOption[]; hotelServices?: HotelServiceOption[]; orderStartDate?: string }) {
  const field = `${name}.${index}.${fieldKey}`;
  if (type === 'anySupplier' || type === 'anyService' || type === 'guidePick') {
    const setField = (key: string, value: unknown) => setValue?.(`${name}.${index}.${key}` as any, value as any, { shouldDirty: true });
    const current = row as { supplierId?: string; serviceId?: string; guideId?: string } | undefined;
    if (type === 'anySupplier') return <SupplierPickerCell row={current} setField={setField} />;
    if (type === 'anyService') return <ServicePickerCell row={current} setField={setField} priceField={name === 'salesItems' ? 'unitPrice' : 'netPrice'} fillDescription={name !== 'operationItems'} />;
    return <GuidePickerCell row={current} setField={setField} />;
  }
  if (type === 'supplier') {
    const supplierField = register(field as any);
    const selectedSupplierId = text(row?.supplierId);
    const selectedService = hotelServices.find((service) => service.id === text(row?.serviceId));
    return <select {...supplierField} onChange={(event) => {
      supplierField.onChange(event);
      if (!setValue) return;
      const supplierId = event.target.value;
      setValue(`${name}.${index}.supplierId` as any, supplierId, { shouldDirty: true });
      if (!supplierId) {
        setValue(`${name}.${index}.serviceId` as any, '', { shouldDirty: true });
        setValue(`${name}.${index}.serviceType` as any, '', { shouldDirty: true });
        if (name === 'salesItems') {
          setValue(`${name}.${index}.description` as any, '', { shouldDirty: true });
          setValue(`${name}.${index}.unitPrice` as any, 0, { shouldDirty: true });
        }
        if (name === 'operationItems') setValue(`${name}.${index}.netPrice` as any, 0, { shouldDirty: true });
        return;
      }
      if (!selectedService || selectedService.supplierId === supplierId) return;
      setValue(`${name}.${index}.serviceId` as any, '', { shouldDirty: true });
      if (name === 'salesItems') {
        setValue(`${name}.${index}.description` as any, '', { shouldDirty: true });
        setValue(`${name}.${index}.unitPrice` as any, 0, { shouldDirty: true });
      }
      if (name === 'operationItems') setValue(`${name}.${index}.netPrice` as any, 0, { shouldDirty: true });
    }}><option value="">Chọn khách sạn</option>{hotelSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id} disabled={supplier.selectable === false && supplier.id !== selectedSupplierId}>{supplier.name}{supplier.selectable === false ? ' - Khách sạn không còn hoạt động' : ''}</option>)}</select>;
  }
  if (type === 'hotelService') {
    const serviceField = register(field as any);
    const selectedSupplierId = text(row?.supplierId);
    const selectedServiceId = text(row?.serviceId);
    const selectedService = hotelServices.find((service) => service.id === selectedServiceId);
    const supplierServices = selectedSupplierId ? hotelServices.filter((service) => service.supplierId === selectedSupplierId) : hotelServices;
    const serviceOptions = selectedService && !supplierServices.some((service) => service.id === selectedService.id) ? [selectedService, ...supplierServices] : supplierServices;
    const selectedRemaining = selectedService ? hotelAllotmentRemaining(selectedService.allotments, text(row?.serviceDate), orderStartDate) : 0;
    return <div className="orderHotelServiceCell">
      <select {...serviceField} onChange={(event) => {
        serviceField.onChange(event);
        if (!setValue) return;
        if (!event.target.value) {
          if (name === 'salesItems') {
            setValue(`${name}.${index}.description` as any, '', { shouldDirty: true });
            setValue(`${name}.${index}.unitPrice` as any, 0, { shouldDirty: true });
          }
          if (name === 'operationItems') setValue(`${name}.${index}.netPrice` as any, 0, { shouldDirty: true });
          return;
        }
        const service = hotelServices.find((option) => option.id === event.target.value);
        if (!service) return;
        setValue(`${name}.${index}.supplierId` as any, service.supplierId, { shouldDirty: true });
        setValue(`${name}.${index}.serviceType` as any, 'HOTEL', { shouldDirty: true });
        if (name === 'salesItems') {
          setValue(`${name}.${index}.description` as any, service.serviceName, { shouldDirty: true });
          setValue(`${name}.${index}.unitPrice` as any, safeNumber(service.sellingPrice), { shouldDirty: true });
        }
        if (name === 'operationItems') setValue(`${name}.${index}.netPrice` as any, safeNumber(service.netPrice), { shouldDirty: true });
      }}>
        <option value="">Chọn dịch vụ phòng</option>
        {serviceOptions.map((service) => {
          const remaining = hotelAllotmentRemaining(service.allotments, text(row?.serviceDate), orderStartDate);
          const availability = `Còn ${remaining} phòng`;
          const label = service.selectable ? `${service.supplierName} - ${service.serviceName} - ${availability}` : `${service.supplierName} - ${service.serviceName} - Dịch vụ không còn hoạt động`;
          return <option key={service.id} value={service.id} disabled={!service.selectable && service.id !== selectedServiceId}>{label}</option>;
        })}
      </select>
      <span className="orderHotelServiceHint">Tồn quỹ chỉ mang tính tham khảo; hệ thống kiểm tra lại khi lưu.</span>
      {serviceOptions.length === 0 ? <span className="orderHotelEmptyOptions">Không có dịch vụ phòng phù hợp.</span> : null}
      {selectedService ? <span className={`orderHotelServiceHint ${selectedService.selectable && selectedRemaining > 0 ? 'available' : 'unavailable'}`}>{selectedService.selectable ? `Còn ${selectedRemaining} phòng` : 'Dịch vụ không còn hoạt động'}</span> : null}
    </div>;
  }
  if (type === 'textarea') return <textarea rows={2} {...register(field as any)} />;
  if (type === 'status') return <select {...register(field as any)}><option value="WAITING">{viStatus('WAITING')}</option><option value="REQUESTED">{viStatus('REQUESTED')}</option><option value="CONFIRMED">{viStatus('CONFIRMED')}</option><option value="OPERATING">{viStatus('OPERATING')}</option><option value="COMPLETED">{viStatus('COMPLETED')}</option><option value="CANCELLED">{viStatus('CANCELLED')}</option></select>;
  if (type === 'holdGroup') return <HoldGroupSelect registration={register(field as any)} />;
  if (type === 'guideSettlement') return <select {...register(field as any)}><option value="">Chưa trả tour</option><option value="SETTLED">Đã trả tour, đã quyết toán</option></select>;
  if (type === 'passengerType') return <select {...register(field as any)}><option value="ADULT">Người lớn</option><option value="CHILD">Trẻ em</option><option value="INFANT">Em bé</option></select>;
  if (type === 'language') return <select {...register(field as any)}><option value="VN">Tiếng Việt</option><option value="EN">Tiếng Anh</option></select>;
  if (type === 'number') return <input type="number" {...numberInputProps(name, fieldKey)} {...register(field as any)} />;
  return <input type={type || 'text'} {...register(field as any)} />;
}

function GroupFlightProgress({ steps }: { steps: ReturnType<typeof groupFlightSteps> }) {
  return (
    <ol className="groupFlightSteps" aria-label="Tiến độ vé đoàn">
      {steps.map((step) => (
        <li key={step.key} className={`groupFlightStep groupFlightStep-${step.state}`}>
          <strong>{groupFlightDeadlineText(step)}</strong>
          <span>{step.deadline ? `Hạn ${step.deadline.slice(0, 10).split('-').reverse().join('/')}` : 'Chưa có hạn'} · {step.detail}</span>
        </li>
      ))}
    </ol>
  );
}
