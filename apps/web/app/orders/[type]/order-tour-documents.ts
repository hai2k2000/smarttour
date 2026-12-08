import { viStatus } from '../../i18n';

type SupplierLabel = { id: string; supplierCode: string | null; name: string } | null;

export type OrderTourDocumentsModel = {
  version: number;
  generatedAt: string;
  order: {
    id: string;
    type: string;
    systemCode: string;
    tourCode: string | null;
    name: string;
    route: string | null;
    startDate: string | null;
    endDate: string | null;
    status: string;
    currency: string;
    createdBy: string | null;
    branch: string | null;
    department: string | null;
    customerName: string | null;
    customerPhone: string | null;
    agencyName: string | null;
    operatorOwner: string | null;
    approver: string | null;
    adultQty: number;
    childQty: number;
    infantQty: number;
    quantity: number;
    transportType: string | null;
    pickupPoint: string | null;
    dropoffPoint: string | null;
    settledAt: string | null;
    note: string | null;
    handoverRequest: string | null;
  };
  summary: {
    totalRevenue: number;
    paidAmount: number;
    remainingRevenue: number;
    totalCost: number;
    paidCost: number;
    remainingCost: number;
    profit: number;
    commission: number;
  };
  guides: Array<{ id: string; guideName: string | null; phone: string | null; language: string | null; note: string | null }>;
  itineraries: Array<{
    id: string;
    dayNo: number;
    title: string | null;
    content: string | null;
    destination: string | null;
    meals: string | null;
    hotel: string | null;
    restaurant: string | null;
    note: string | null;
  }>;
  handoverItems: Array<{ id: string; itemName: string; quantity: number; note: string | null }>;
  salesItems: Array<{
    id: string;
    serviceType: string | null;
    description: string | null;
    quantity: number;
    serviceCount: number;
    unitPrice: number;
    vat: number;
    amount: number;
    note: string | null;
  }>;
  operationItems: Array<{
    id: string;
    serviceType: string | null;
    serviceName: string | null;
    bookingCode: string | null;
    serviceDate: string | null;
    quantity: number;
    netPrice: number;
    vat: number;
    amount: number;
    status: string;
    note: string | null;
    supplier: SupplierLabel;
  }>;
  supplierPaid: Record<string, number>;
  members: Array<{
    id: string;
    fullName: string;
    gender: string | null;
    birthday: string | null;
    phone: string | null;
    identityNumber: string | null;
    nationality: string | null;
    passengerType: string | null;
    note: string | null;
  }>;
};

export type OrderTourDocumentKind =
  | 'tour-order'
  | 'settlement'
  | 'settlement-by-supplier'
  | 'settlement-by-service'
  | 'members'
  | 'members-short'
  | 'handover';

export const ORDER_TOUR_DOCUMENT_KINDS: Array<{ kind: OrderTourDocumentKind; label: string }> = [
  { kind: 'tour-order', label: 'Lệnh điều tour' },
  { kind: 'settlement', label: 'Quyết toán (mặc định)' },
  { kind: 'settlement-by-supplier', label: 'Quyết toán theo nhà cung cấp' },
  { kind: 'settlement-by-service', label: 'Quyết toán theo dịch vụ' },
  { kind: 'members', label: 'Danh sách thành viên (đầy đủ)' },
  { kind: 'members-short', label: 'Danh sách thành viên (rút gọn)' },
  { kind: 'handover', label: 'Biên bản bàn giao dụng cụ' },
];

const TITLES: Record<OrderTourDocumentKind, string> = {
  'tour-order': 'LỆNH ĐIỀU TOUR',
  settlement: 'BẢNG QUYẾT TOÁN TOUR',
  'settlement-by-supplier': 'BẢNG QUYẾT TOÁN THEO NHÀ CUNG CẤP',
  'settlement-by-service': 'BẢNG QUYẾT TOÁN THEO DỊCH VỤ',
  members: 'DANH SÁCH THÀNH VIÊN ĐOÀN',
  'members-short': 'DANH SÁCH THÀNH VIÊN ĐOÀN',
  handover: 'BIÊN BẢN BÀN GIAO DỤNG CỤ',
};

const FILE_SUFFIX: Record<OrderTourDocumentKind, string> = {
  'tour-order': 'lenh-dieu-tour',
  settlement: 'quyet-toan',
  'settlement-by-supplier': 'quyet-toan-ncc',
  'settlement-by-service': 'quyet-toan-dich-vu',
  members: 'ds-thanh-vien',
  'members-short': 'ds-thanh-vien-rut-gon',
  handover: 'ban-giao',
};

export function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function date(value?: string | null) {
  if (!value) return '-';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

function money(value: unknown) {
  return Number(value ?? 0).toLocaleString('vi-VN');
}

function qty(value: unknown) {
  return Number(value ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}

function cell(value: unknown) {
  return escapeHtml(value === null || value === undefined || value === '' ? '-' : value);
}

function multiline(value?: string | null) {
  return escapeHtml(value ?? '').replace(/\r\n?/g, '\n').replaceAll('\n', '<br>');
}

function num(value: string) {
  return `<span class="number">${value}</span>`;
}

function info(label: string, value: unknown) {
  return `<tr class="infoRow"><td class="infoLabel">${escapeHtml(label)}</td><td class="infoValue"><strong>${cell(value)}</strong></td></tr>`;
}

function table(headers: string[], rows: string[][], footer?: string[]) {
  if (!rows.length) return '<p class="muted">Chưa có dữ liệu.</p>';
  const head = `<thead><tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join('')}</tr></thead>`;
  const body = `<tbody>${rows.map((cells) => `<tr>${cells.map((entry) => `<td>${entry}</td>`).join('')}</tr>`).join('')}</tbody>`;
  const foot = footer ? `<tfoot><tr>${footer.map((entry) => `<td><strong>${entry}</strong></td>`).join('')}</tr></tfoot>` : '';
  return `<table>${head}${body}${foot}</table>`;
}

function signatures(roles: Array<[string, string | null]>) {
  return `<table class="signaturesTable"><tbody><tr>${roles
    .map(([role, name]) => `<td><strong>${escapeHtml(role)}</strong><div class="muted">(Ký, ghi rõ họ tên)</div><div class="signatureSpace"></div><span>${name ? escapeHtml(name) : ''}</span></td>`)
    .join('')}</tr></tbody></table>`;
}

function pax(model: OrderTourDocumentsModel) {
  const { adultQty, childQty, infantQty } = model.order;
  return `${adultQty} NL / ${childQty} TE / ${infantQty} EB`;
}

function header(model: OrderTourDocumentsModel) {
  const o = model.order;
  return `<table class="documentBlocks"><tbody><tr>
    <td><table class="infoTable"><tbody>${info('Mã đơn', o.systemCode)}${info('Mã tour', o.tourCode)}${info('Tên tour', o.name)}${info('Hành trình', o.route)}${info('Ngày đi', date(o.startDate))}${info('Ngày về', date(o.endDate))}</tbody></table></td>
    <td><table class="infoTable"><tbody>${info('Khách hàng / đoàn', o.customerName)}${info('Đại lý', o.agencyName)}${info('Số khách', pax(model))}${info('Điều hành', o.operatorOwner)}${info('Nhân viên bán', o.createdBy)}${info('Trạng thái', viStatus(o.status))}</tbody></table></td>
  </tr></tbody></table>`;
}

function tourOrderBody(model: OrderTourDocumentsModel) {
  const o = model.order;
  const guides = table(
    ['Hướng dẫn viên', 'Điện thoại', 'Ngôn ngữ', 'Ghi chú'],
    model.guides.map((guide) => [cell(guide.guideName), cell(guide.phone), cell(guide.language), cell(guide.note)]),
  );
  const itinerary = table(
    ['Ngày', 'Nội dung', 'Bữa ăn', 'Khách sạn / nhà hàng', 'Ghi chú'],
    model.itineraries.map((day) => [
      `Ngày ${day.dayNo}`,
      `<strong>${cell(day.title ?? day.destination)}</strong>${day.content ? `<br>${multiline(day.content)}` : ''}`,
      cell(day.meals),
      `${cell(day.hotel)}<br><span class="muted">${cell(day.restaurant)}</span>`,
      cell(day.note),
    ]),
  );
  const services = table(
    ['Ngày dùng', 'Dịch vụ', 'Nhà cung cấp', 'Mã xác nhận', 'SL', 'Trạng thái', 'Ghi chú'],
    model.operationItems.map((item) => [
      cell(date(item.serviceDate)),
      cell(item.serviceName ?? item.serviceType),
      cell(item.supplier?.name),
      cell(item.bookingCode),
      num(qty(item.quantity)),
      cell(viStatus(item.status)),
      cell(item.note),
    ]),
  );
  const transport = `<table class="infoTable"><tbody>${info('Phương tiện', o.transportType)}${info('Điểm đón', o.pickupPoint)}${info('Điểm trả', o.dropoffPoint)}${info('Liên hệ khách', o.customerPhone)}</tbody></table>`;
  const handover = model.handoverItems.length
    ? `<h2>Dụng cụ bàn giao</h2>${table(['Tên', 'SL', 'Ghi chú'], model.handoverItems.map((item) => [cell(item.itemName), num(qty(item.quantity)), cell(item.note)]))}`
    : '';
  const requests = o.handoverRequest ? `<div class="note"><strong>Yêu cầu với hướng dẫn viên</strong><p>${multiline(o.handoverRequest)}</p></div>` : '';
  const note = o.note ? `<div class="note"><strong>Ghi chú</strong><p>${multiline(o.note)}</p></div>` : '';
  return `${header(model)}
    <h2>Hướng dẫn viên</h2>${guides}
    <h2>Vận chuyển</h2>${transport}
    <h2>Lịch trình</h2>${itinerary}
    <h2>Dịch vụ đã đặt</h2>${services}
    ${handover}${requests}${note}
    ${signatures([['Giám đốc', null], ['Điều hành', o.operatorOwner], ['Hướng dẫn viên', model.guides[0]?.guideName ?? null]])}`;
}

function revenueTable(model: OrderTourDocumentsModel) {
  const total = model.salesItems.reduce((sum, item) => sum + item.amount, 0);
  return table(
    ['Khoản thu', 'Diễn giải', 'SL', 'Số lượt', 'Đơn giá', 'VAT %', 'Thành tiền'],
    model.salesItems.map((item) => [cell(item.serviceType), cell(item.description), num(qty(item.quantity)), num(qty(item.serviceCount)), num(money(item.unitPrice)), num(qty(item.vat)), num(money(item.amount))]),
    ['Tổng thu', '', '', '', '', '', num(money(total))],
  );
}

function summaryBlock(model: OrderTourDocumentsModel) {
  const s = model.summary;
  const margin = s.totalRevenue ? `${((s.profit / s.totalRevenue) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%` : '-';
  return `<table class="documentBlocks"><tbody><tr>
    <td><table class="infoTable"><tbody>${info('Tổng thu', money(s.totalRevenue))}${info('Đã thu', money(s.paidAmount))}${info('Còn phải thu', money(s.remainingRevenue))}</tbody></table></td>
    <td><table class="infoTable"><tbody>${info('Tổng chi', money(s.totalCost))}${info('Đã chi', money(s.paidCost))}${info('Còn phải chi', money(s.remainingCost))}</tbody></table></td>
  </tr></tbody></table>
  <table class="infoTable totals"><tbody>${info('Hoa hồng', money(s.commission))}${info(`Lợi nhuận (${model.order.currency})`, money(s.profit))}${info('Tỷ suất lợi nhuận', margin)}${info('Ngày quyết toán', date(model.order.settledAt))}</tbody></table>`;
}

type Group = { key: string; label: string; amount: number; count: number; paid: number | null };

function groupCosts(model: OrderTourDocumentsModel, by: 'supplier' | 'service') {
  const groups = new Map<string, Group>();
  for (const item of model.operationItems) {
    const key = by === 'supplier' ? item.supplier?.id ?? '' : (item.serviceType ?? '').trim();
    const label = by === 'supplier' ? item.supplier?.name ?? 'Chưa gán nhà cung cấp' : key || 'Khác';
    const group = groups.get(key) ?? { key, label, amount: 0, count: 0, paid: by === 'supplier' && key ? model.supplierPaid[key] ?? 0 : null };
    group.amount += item.amount;
    group.count += 1;
    groups.set(key, group);
  }
  return [...groups.values()];
}

function costTable(model: OrderTourDocumentsModel) {
  const total = model.operationItems.reduce((sum, item) => sum + item.amount, 0);
  return table(
    ['Ngày', 'Dịch vụ', 'Nhà cung cấp', 'SL', 'Giá NET', 'VAT %', 'Thành tiền', 'Trạng thái'],
    model.operationItems.map((item) => [cell(date(item.serviceDate)), cell(item.serviceName ?? item.serviceType), cell(item.supplier?.name), num(qty(item.quantity)), num(money(item.netPrice)), num(qty(item.vat)), num(money(item.amount)), cell(viStatus(item.status))]),
    ['Tổng chi', '', '', '', '', '', num(money(total)), ''],
  );
}

function settlementBody(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind) {
  let costs: string;
  if (kind === 'settlement-by-supplier') {
    const groups = groupCosts(model, 'supplier');
    const totals = groups.reduce((acc, group) => ({ amount: acc.amount + group.amount, paid: acc.paid + (group.paid ?? 0) }), { amount: 0, paid: 0 });
    costs = table(
      ['Nhà cung cấp', 'Số dịch vụ', 'Phải trả', 'Đã trả (phiếu chi đã duyệt)', 'Còn phải trả'],
      groups.map((group) => [cell(group.label), num(qty(group.count)), num(money(group.amount)), num(money(group.paid ?? 0)), num(money(group.amount - (group.paid ?? 0)))]),
      ['Tổng', '', num(money(totals.amount)), num(money(totals.paid)), num(money(totals.amount - totals.paid))],
    );
  } else if (kind === 'settlement-by-service') {
    const groups = groupCosts(model, 'service');
    const total = groups.reduce((sum, group) => sum + group.amount, 0);
    costs = table(
      ['Loại dịch vụ', 'Số dòng', 'Thành tiền', 'Tỷ trọng'],
      groups.map((group) => [cell(group.label), num(qty(group.count)), num(money(group.amount)), num(total ? `${((group.amount / total) * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%` : '-')]),
      ['Tổng', '', num(money(total)), ''],
    );
  } else {
    costs = costTable(model);
  }
  return `${header(model)}
    <h2>Phần thu</h2>${revenueTable(model)}
    <h2>Phần chi</h2>${costs}
    <h2>Kết quả</h2>${summaryBlock(model)}
    ${signatures([['Người lập', model.order.operatorOwner], ['Kế toán', null], ['Giám đốc', model.order.approver]])}`;
}

function membersBody(model: OrderTourDocumentsModel, short: boolean) {
  const rows = model.members.map((member, index) =>
    short
      ? [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday))]
      : [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday)), cell(member.passengerType), cell(member.identityNumber), cell(member.nationality), cell(member.phone), cell(member.note)],
  );
  const headers = short ? ['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh'] : ['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Loại khách', 'CCCD / hộ chiếu', 'Quốc tịch', 'Điện thoại', 'Ghi chú'];
  return `${header(model)}<h2>Danh sách (${model.members.length} khách)</h2>${table(headers, rows)}`;
}

function handoverBody(model: OrderTourDocumentsModel) {
  return `${header(model)}
    <h2>Dụng cụ bàn giao</h2>${table(['STT', 'Tên dụng cụ', 'Số lượng', 'Ghi chú', 'Đã nhận lại'], model.handoverItems.map((item, index) => [num(String(index + 1)), cell(item.itemName), num(qty(item.quantity)), cell(item.note), '']))}
    ${model.order.handoverRequest ? `<div class="note"><strong>Yêu cầu</strong><p>${multiline(model.order.handoverRequest)}</p></div>` : ''}
    ${signatures([['Bên giao', model.order.operatorOwner], ['Bên nhận (HDV)', model.guides[0]?.guideName ?? null]])}`;
}

const CSS = `
  @page { size: A4; margin: 11mm; }
  * { box-sizing: border-box; }
  body { margin: 0; color: #24313a; font: 11px/1.38 Aptos, "Segoe UI", sans-serif; }
  h1 { margin: 4px 0 5px; color: #173b44; font: 700 20px/1.2 Georgia, serif; text-align: center; }
  h2 { margin: 13px 0 6px; padding: 4px 7px; border-left: 4px solid #d97706; background: #fff7ed; color: #7c2d12; font-size: 11px; letter-spacing: .04em; text-transform: uppercase; }
  p { margin: 4px 0; }
  .brand { color: #0f766e; font-weight: 800; letter-spacing: .18em; text-align: center; }
  .documentCode { margin-bottom: 11px; color: #64748b; text-align: center; }
  .documentBlocks { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .documentBlocks > tbody > tr > td { width: 50%; border: 0; padding: 0 6px; vertical-align: top; }
  .infoTable { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11px; }
  .infoRow td { border: 0; border-bottom: 1px dotted #cbd5e1; padding: 2px 0; vertical-align: top; }
  .infoLabel { width: 42%; color: #64748b; }
  .infoValue { width: 58%; text-align: right; overflow-wrap: anywhere; }
  .totals { margin-top: 8px; }
  table { width: 100%; border-collapse: collapse; margin-top: 5px; font-size: 10px; }
  th, td { border: 1px solid #cbd5e1; padding: 4px 5px; vertical-align: top; overflow-wrap: anywhere; }
  th { background: #e7f5f2; color: #115e59; text-align: left; }
  tfoot td { background: #f8fafc; }
  tr { page-break-inside: avoid; }
  .number { display: block; text-align: right; white-space: nowrap; }
  .note { margin-top: 7px; padding: 7px 9px; border: 1px solid #e2e8f0; background: #f8fafc; }
  .signaturesTable { margin-top: 24px; text-align: center; table-layout: fixed; }
  .signaturesTable td { border: 0; vertical-align: top; }
  .signatureSpace { height: 58px; }
  .muted { color: #64748b; }
  .generated { margin-top: 18px; font-size: 9px; text-align: right; }
  @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
`;

export function orderTourDocumentHtml(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind) {
  let body: string;
  if (kind === 'tour-order') body = tourOrderBody(model);
  else if (kind === 'members' || kind === 'members-short') body = membersBody(model, kind === 'members-short');
  else if (kind === 'handover') body = handoverBody(model);
  else body = settlementBody(model, kind);
  const generatedAt = new Date(model.generatedAt).toLocaleString('vi-VN');
  return `<!doctype html><html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40"><head><meta charset="utf-8"><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><title>${cell(model.order.systemCode)}</title><style>${CSS}</style></head><body>
    <div class="brand">SMARTTOUR</div>
    <h1>${escapeHtml(TITLES[kind])}</h1>
    <p class="documentCode">Đơn: ${cell(model.order.systemCode)}</p>
    ${body}
    <p class="muted generated">Tạo lúc ${escapeHtml(generatedAt)}</p>
  </body></html>`;
}

export function orderTourDocumentFileName(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind) {
  const base = model.order.systemCode
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${base || 'don-hang'}-${FILE_SUFFIX[kind]}.doc`;
}

export function downloadOrderTourDocument(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind) {
  const blob = new Blob(['﻿', orderTourDocumentHtml(model, kind)], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = orderTourDocumentFileName(model, kind);
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

export function printOrderTourDocument(popup: Window, model: OrderTourDocumentsModel, kind: OrderTourDocumentKind) {
  popup.document.open();
  try {
    popup.document.write(orderTourDocumentHtml(model, kind));
  } finally {
    popup.document.close();
  }
  let printed = false;
  const print = () => {
    if (printed) return;
    printed = true;
    popup.focus();
    popup.print();
  };
  popup.setTimeout(print, 2_000);
  const ready = popup.document.fonts?.ready;
  if (ready && typeof ready.then === 'function') void ready.then(print, print);
  else print();
}
