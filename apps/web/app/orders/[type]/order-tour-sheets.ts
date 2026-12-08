import { viStatus } from '../../i18n';
import type { XlsxCell, XlsxSheet } from '../../xlsx-writer';
import {
  orderSuppliers,
  orderTourDocumentFileName,
  type OrderTourDocumentKind,
  type OrderTourDocumentOptions,
  type OrderTourDocumentsModel,
} from './order-tour-documents';

/**
 * Excel versions of the order documents (TourKit: xuất Excel phiếu điều hành dịch vụ, chiết tính tour).
 * Numbers stay numbers so the sheet can be summed and filtered; dates are dd/mm/yyyy text.
 */

const vnDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '');
const HOLD_STATUS: Record<string, string> = { HOLDING: 'Giữ chỗ', DEPOSITED: 'Đã cọc', CONFIRMED: 'Xác nhận', CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn' };

class SheetBuilder {
  rows: XlsxCell[][] = [];
  bold: number[] = [];
  constructor(private readonly name: string, private readonly widths: number[]) {}
  title(text: string) {
    this.bold.push(this.rows.length);
    this.rows.push([text]);
  }
  blank() {
    this.rows.push([]);
  }
  pair(label: string, value: XlsxCell) {
    this.rows.push([label, value ?? '']);
  }
  table(headers: string[], body: XlsxCell[][], footer?: XlsxCell[]) {
    this.bold.push(this.rows.length);
    this.rows.push(headers);
    this.rows.push(...body);
    if (footer) {
      this.bold.push(this.rows.length);
      this.rows.push(footer);
    }
  }
  sheet(): XlsxSheet {
    return { name: this.name, rows: this.rows, boldRows: this.bold, widths: this.widths };
  }
}

function orderInfo(sheet: SheetBuilder, model: OrderTourDocumentsModel) {
  const o = model.order;
  sheet.pair('Mã đơn', o.systemCode);
  sheet.pair('Mã tour', o.tourCode);
  sheet.pair('Tên tour', o.name);
  sheet.pair('Hành trình', o.route);
  sheet.pair('Ngày đi', vnDate(o.startDate));
  sheet.pair('Ngày về', vnDate(o.endDate));
  sheet.pair('Khách hàng / đoàn', o.customerName);
  sheet.pair('Số khách', `${o.adultQty} NL / ${o.childQty} TE / ${o.infantQty} EB`);
  sheet.pair('Điều hành', o.operatorOwner);
  sheet.pair('Nhân viên bán', o.createdBy);
}

function operationRows(model: OrderTourDocumentsModel, supplierId?: string) {
  return model.operationItems
    .filter((item) => !supplierId || item.supplier?.id === supplierId)
    .map((item) => [vnDate(item.serviceDate), item.serviceType, item.serviceName, item.supplier?.name ?? '', item.bookingCode, item.quantity, item.netPrice, item.vat, item.amount, viStatus(item.status), item.note]);
}

const OPERATION_HEADERS = ['Ngày sử dụng', 'Loại dịch vụ', 'Dịch vụ', 'Nhà cung cấp', 'Mã booking', 'Số lượng', 'Đơn giá', 'VAT %', 'Thành tiền', 'Trạng thái', 'Ghi chú'];
const OPERATION_WIDTHS = [14, 18, 28, 26, 14, 10, 14, 8, 16, 14, 30];

function operationSheet(model: OrderTourDocumentsModel): XlsxSheet[] {
  const sheet = new SheetBuilder('Phiếu điều hành', OPERATION_WIDTHS);
  sheet.title('PHIẾU ĐIỀU HÀNH DỊCH VỤ');
  orderInfo(sheet, model);
  sheet.blank();
  const rows = operationRows(model);
  sheet.table(OPERATION_HEADERS, rows, ['Tổng chi', '', '', '', '', '', '', '', model.operationItems.reduce((sum, item) => sum + item.amount, 0)]);
  if (model.guides.length) {
    sheet.blank();
    sheet.table(['Hướng dẫn viên', 'Điện thoại', 'Ngôn ngữ', 'Ghi chú'], model.guides.map((guide) => [guide.guideName, guide.phone, guide.language, guide.note]));
  }
  const itinerary = new SheetBuilder('Lịch trình', [10, 30, 60, 16, 24, 24]);
  itinerary.table(['Ngày', 'Tiêu đề', 'Nội dung', 'Bữa ăn', 'Khách sạn', 'Nhà hàng'], model.itineraries.map((day) => [`Ngày ${day.dayNo}`, day.title ?? day.destination, day.content, day.meals, day.hotel, day.restaurant]));
  return model.itineraries.length ? [sheet.sheet(), itinerary.sheet()] : [sheet.sheet()];
}

function revenueRows(model: OrderTourDocumentsModel) {
  return model.salesItems.map((item) => [item.serviceType, item.description, item.quantity, item.serviceCount, item.unitPrice, item.vat, item.amount]);
}

/** Chiết tính tour: revenue lines, cost lines (as entered, by supplier or by service) and the result. */
function costingSheet(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind): XlsxSheet[] {
  const s = model.summary;
  const sheet = new SheetBuilder('Chiết tính', [26, 30, 12, 12, 16, 10, 18, 14, 16, 12, 30]);
  sheet.title(kind === 'settlement' ? 'CHIẾT TÍNH / QUYẾT TOÁN TOUR' : kind === 'settlement-by-supplier' ? 'QUYẾT TOÁN THEO NHÀ CUNG CẤP' : 'QUYẾT TOÁN THEO DỊCH VỤ');
  orderInfo(sheet, model);
  sheet.blank();
  sheet.title('Phần thu');
  sheet.table(['Khoản thu', 'Diễn giải', 'SL', 'Số lượt', 'Đơn giá', 'VAT %', 'Thành tiền'], revenueRows(model), ['Tổng thu', '', '', '', '', '', model.salesItems.reduce((sum, item) => sum + item.amount, 0)]);
  sheet.blank();
  sheet.title('Phần chi');
  if (kind === 'settlement') {
    sheet.table(OPERATION_HEADERS, operationRows(model), ['Tổng chi', '', '', '', '', '', '', '', model.operationItems.reduce((sum, item) => sum + item.amount, 0)]);
  } else {
    const groups = new Map<string, { label: string; amount: number; count: number; paid: number | null }>();
    for (const item of model.operationItems) {
      const key = kind === 'settlement-by-supplier' ? item.supplier?.id ?? '' : (item.serviceType ?? '').trim();
      const label = kind === 'settlement-by-supplier' ? item.supplier?.name ?? 'Chưa gán nhà cung cấp' : key || 'Khác';
      const group = groups.get(key) ?? { label, amount: 0, count: 0, paid: kind === 'settlement-by-supplier' && key ? model.supplierPaid[key] ?? 0 : null };
      group.amount += item.amount;
      group.count += 1;
      groups.set(key, group);
    }
    const rows = [...groups.values()].map((group) => (kind === 'settlement-by-supplier' ? [group.label, group.count, group.amount, group.paid ?? 0, group.amount - (group.paid ?? 0)] : [group.label, group.count, group.amount]));
    const total = [...groups.values()].reduce((sum, group) => sum + group.amount, 0);
    if (kind === 'settlement-by-supplier') sheet.table(['Nhà cung cấp', 'Số dòng', 'Tổng chi', 'Đã chi', 'Còn phải chi'], rows, ['Tổng', '', total]);
    else sheet.table(['Loại dịch vụ', 'Số dòng', 'Tổng chi'], rows, ['Tổng', '', total]);
  }
  sheet.blank();
  sheet.title('Kết quả');
  sheet.pair('Tổng thu', s.totalRevenue);
  sheet.pair('Đã thu', s.paidAmount);
  sheet.pair('Còn phải thu', s.remainingRevenue);
  sheet.pair('Tổng chi', s.totalCost);
  sheet.pair('Đã chi', s.paidCost);
  sheet.pair('Còn phải chi', s.remainingCost);
  sheet.pair('Hoa hồng', s.commission);
  sheet.pair(`Lợi nhuận (${model.order.currency})`, s.profit);
  sheet.pair('Tỷ suất lợi nhuận (%)', s.totalRevenue ? Math.round((s.profit / s.totalRevenue) * 1000) / 10 : '');
  return [sheet.sheet()];
}

function membersSheet(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind): XlsxSheet[] {
  const short = kind === 'members-short';
  const byGroup = kind === 'members-by-group';
  const groupCode = new Map((model.holdGroups ?? []).map((group) => [group.id, group.code]));
  const sheet = new SheetBuilder('Thành viên', byGroup ? [6, 14, 28, 10, 14, 14, 18, 14, 30] : [6, 28, 10, 14, 14, 18, 14, 14, 30]);
  sheet.title('DANH SÁCH THÀNH VIÊN ĐOÀN');
  orderInfo(sheet, model);
  sheet.blank();
  const members = byGroup ? [...model.members].sort((a, b) => (groupCode.get(a.holdGroupId ?? '') ?? '~').localeCompare(groupCode.get(b.holdGroupId ?? '') ?? '~')) : model.members;
  if (short) sheet.table(['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Loại khách'], members.map((m, i) => [i + 1, m.fullName, m.gender, vnDate(m.birthday), m.passengerType]));
  else if (byGroup) sheet.table(['STT', 'Nhóm', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Điện thoại', 'CCCD / hộ chiếu', 'Loại khách', 'Ghi chú'], members.map((m, i) => [i + 1, groupCode.get(m.holdGroupId ?? '') ?? 'Chưa xếp nhóm', m.fullName, m.gender, vnDate(m.birthday), m.phone, m.identityNumber, m.passengerType, m.note]));
  else if (members.some((m) => m.ticketNumber)) sheet.table(['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Điện thoại', 'CCCD / hộ chiếu', 'Số vé', 'Loại khách', 'Ghi chú'], members.map((m, i) => [i + 1, m.fullName, m.gender, vnDate(m.birthday), m.phone, m.identityNumber, m.ticketNumber ?? '', m.passengerType, m.note]));
  else sheet.table(['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Điện thoại', 'CCCD / hộ chiếu', 'Quốc tịch', 'Loại khách', 'Ghi chú'], members.map((m, i) => [i + 1, m.fullName, m.gender, vnDate(m.birthday), m.phone, m.identityNumber, m.nationality, m.passengerType, m.note]));
  return [sheet.sheet()];
}

function supplierBookingSheets(model: OrderTourDocumentsModel, supplierId?: string): XlsxSheet[] {
  const suppliers = orderSuppliers(model).filter((supplier) => !supplierId || supplier.id === supplierId);
  return suppliers.map((supplier) => {
    const sheet = new SheetBuilder(supplier.supplierCode || supplier.name, OPERATION_WIDTHS);
    sheet.title('ĐỀ NGHỊ ĐẶT DỊCH VỤ');
    sheet.pair('Kính gửi', supplier.name);
    sheet.pair('Người liên hệ', supplier.contactPerson);
    sheet.pair('Điện thoại', supplier.phone);
    sheet.pair('Email', supplier.email);
    orderInfo(sheet, model);
    sheet.blank();
    const items = model.operationItems.filter((item) => item.supplier?.id === supplier.id);
    sheet.table(OPERATION_HEADERS, operationRows(model, supplier.id), ['Tổng cộng', '', '', '', '', '', '', '', items.reduce((sum, item) => sum + item.amount, 0)]);
    return sheet.sheet();
  });
}

function paymentRequestSheet(model: OrderTourDocumentsModel): XlsxSheet[] {
  const s = model.summary;
  const sheet = new SheetBuilder('Đề nghị thanh toán', [26, 30, 12, 12, 16, 10, 18]);
  sheet.title('ĐỀ NGHỊ THANH TOÁN');
  orderInfo(sheet, model);
  sheet.blank();
  sheet.table(['Khoản thu', 'Diễn giải', 'SL', 'Số lượt', 'Đơn giá', 'VAT %', 'Thành tiền'], revenueRows(model), ['Tổng', '', '', '', '', '', s.totalRevenue]);
  sheet.blank();
  sheet.pair('Đã thanh toán', s.paidAmount);
  sheet.pair('Số tiền đề nghị thanh toán', s.remainingRevenue);
  if (model.receipts?.length) {
    sheet.blank();
    sheet.table(['Phiếu thu', 'Ngày', 'Hình thức', 'Số tiền'], model.receipts.map((row) => [row.code, vnDate(row.date), row.method, row.amount]));
  }
  if (model.company?.bankAccount) {
    sheet.blank();
    sheet.pair('Tài khoản', model.company.bankAccount);
    sheet.pair('Nội dung chuyển khoản', [model.order.systemCode, model.order.customerName].filter(Boolean).join(' '));
  }
  return [sheet.sheet()];
}

function holdGroupsSheet(model: OrderTourDocumentsModel, holdGroupId?: string): XlsxSheet[] {
  const groups = (model.holdGroups ?? []).filter((group) => (holdGroupId ? group.id === holdGroupId : true));
  const sheet = new SheetBuilder('Nhóm giữ chỗ', [12, 24, 18, 14, 8, 8, 8, 16, 16, 16, 18, 12]);
  sheet.title('DANH SÁCH NHÓM GIỮ CHỖ');
  orderInfo(sheet, model);
  sheet.blank();
  sheet.table(
    ['Mã nhóm', 'Khách / đại lý', 'Liên hệ', 'Điện thoại', 'NL', 'TE', 'EB', 'Thành tiền', 'Tiền cọc', 'Đã thu', 'Hạn giữ chỗ', 'Trạng thái'],
    groups.map((group) => [group.code, group.customerName ?? group.agencyName ?? '', group.contactName, group.contactPhone, group.adultQty, group.childQty, group.infantQty, group.amount, group.depositRequired, group.paidAmount, group.holdUntil ? new Date(group.holdUntil).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : '', HOLD_STATUS[group.status] ?? group.status]),
  );
  return [sheet.sheet()];
}

function handoverSheet(model: OrderTourDocumentsModel): XlsxSheet[] {
  const sheet = new SheetBuilder('Bàn giao', [6, 36, 10, 40]);
  sheet.title('BIÊN BẢN BÀN GIAO DỤNG CỤ');
  orderInfo(sheet, model);
  sheet.blank();
  sheet.table(['STT', 'Dụng cụ / tài liệu', 'Số lượng', 'Ghi chú'], model.handoverItems.map((item, i) => [i + 1, item.itemName, item.quantity, item.note]));
  return [sheet.sheet()];
}

export function orderTourDocumentSheets(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, options: OrderTourDocumentOptions = {}): XlsxSheet[] {
  switch (kind) {
    case 'tour-order': return operationSheet(model);
    case 'settlement':
    case 'settlement-by-supplier':
    case 'settlement-by-service': return costingSheet(model, kind);
    case 'members':
    case 'members-short':
    case 'members-by-group': return membersSheet(model, kind);
    case 'supplier-booking': return supplierBookingSheets(model, options.supplierId);
    case 'payment-request': return paymentRequestSheet(model);
    case 'hold-confirmation': return holdGroupsSheet(model, options.holdGroupId);
    case 'handover': return handoverSheet(model);
    default: return [];
  }
}

export function orderTourSheetFileName(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, options: OrderTourDocumentOptions = {}) {
  return orderTourDocumentFileName(model, kind, options).replace(/\.doc$/, '.xlsx');
}
