import { viStatus } from '../../i18n';

type SupplierLabel = { id: string; supplierCode: string | null; name: string; contactPerson?: string | null; phone?: string | null; email?: string | null } | null;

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
    customerEmail?: string | null;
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
    /** Air ticket number (flight orders). */
    ticketNumber?: string | null;
    note: string | null;
    holdGroupId?: string | null;
  }>;
  /** FIT orders only: seat hold groups (nhóm giữ chỗ). */
  holdGroups?: OrderTourHoldGroup[];
  /** Company info from settings, for documents sent to the customer. */
  company?: { name: string | null; legalName: string | null; address: string | null; phone: string | null; email: string | null; website: string | null; taxCode: string | null; bankAccount: string | null } | null;
  /** Approved customer receipts for this order. */
  receipts?: Array<{ code: string; date: string | null; method: string; amount: number }>;
};

export type OrderTourHoldGroup = {
  id: string;
  code: string;
  customerName: string | null;
  agencyName: string | null;
  contactName: string;
  contactPhone: string | null;
  contactEmail: string | null;
  adultQty: number;
  childQty: number;
  infantQty: number;
  adultPrice: number;
  childPrice: number;
  infantPrice: number;
  surcharge: number;
  discount: number;
  amount: number;
  depositRequired: number;
  paidAmount: number;
  holdUntil: string | null;
  depositDeadline: string | null;
  status: 'HOLDING' | 'DEPOSITED' | 'CONFIRMED' | 'CANCELLED' | 'EXPIRED';
  salesOwner: string | null;
  note: string | null;
};

export type OrderTourDocumentKind =
  | 'tour-order'
  | 'payment-request'
  | 'supplier-booking'
  | 'settlement'
  | 'settlement-by-supplier'
  | 'settlement-by-service'
  | 'members'
  | 'members-short'
  | 'handover'
  | 'hold-confirmation'
  | 'members-by-group';

export const ORDER_TOUR_DOCUMENT_KINDS: Array<{ kind: OrderTourDocumentKind; label: string }> = [
  { kind: 'tour-order', label: 'Lệnh điều tour' },
  { kind: 'payment-request', label: 'Đề nghị thanh toán (gửi khách)' },
  { kind: 'supplier-booking', label: 'Đặt dịch vụ (gửi nhà cung cấp)' },
  { kind: 'settlement', label: 'Quyết toán (mặc định)' },
  { kind: 'settlement-by-supplier', label: 'Quyết toán theo nhà cung cấp' },
  { kind: 'settlement-by-service', label: 'Quyết toán theo dịch vụ' },
  { kind: 'members', label: 'Danh sách thành viên (đầy đủ)' },
  { kind: 'members-short', label: 'Danh sách thành viên (rút gọn)' },
  { kind: 'handover', label: 'Biên bản bàn giao dụng cụ' },
  { kind: 'hold-confirmation', label: 'Xác nhận giữ chỗ (các nhóm)' },
  { kind: 'members-by-group', label: 'Danh sách khách theo nhóm' },
];

const FIT_ONLY_KINDS: OrderTourDocumentKind[] = ['hold-confirmation', 'members-by-group'];

/** Document kinds offered for an order type: hold group papers only exist on FIT tour orders. */
export function orderTourDocumentKinds(type: string) {
  return type === 'fit-tours' || type === 'FIT_TOUR' ? ORDER_TOUR_DOCUMENT_KINDS : ORDER_TOUR_DOCUMENT_KINDS.filter((entry) => !FIT_ONLY_KINDS.includes(entry.kind));
}

const TITLES: Record<OrderTourDocumentKind, string> = {
  'tour-order': 'LỆNH ĐIỀU TOUR',
  'payment-request': 'ĐỀ NGHỊ THANH TOÁN',
  'supplier-booking': 'ĐỀ NGHỊ ĐẶT DỊCH VỤ',
  settlement: 'BẢNG QUYẾT TOÁN TOUR',
  'settlement-by-supplier': 'BẢNG QUYẾT TOÁN THEO NHÀ CUNG CẤP',
  'settlement-by-service': 'BẢNG QUYẾT TOÁN THEO DỊCH VỤ',
  members: 'DANH SÁCH THÀNH VIÊN ĐOÀN',
  'members-short': 'DANH SÁCH THÀNH VIÊN ĐOÀN',
  handover: 'BIÊN BẢN BÀN GIAO DỤNG CỤ',
  'hold-confirmation': 'XÁC NHẬN GIỮ CHỖ',
  'members-by-group': 'DANH SÁCH KHÁCH THEO NHÓM',
};

const FILE_SUFFIX: Record<OrderTourDocumentKind, string> = {
  'tour-order': 'lenh-dieu-tour',
  'payment-request': 'de-nghi-thanh-toan',
  'supplier-booking': 'dat-dich-vu',
  settlement: 'quyet-toan',
  'settlement-by-supplier': 'quyet-toan-ncc',
  'settlement-by-service': 'quyet-toan-dich-vu',
  members: 'ds-thanh-vien',
  'members-short': 'ds-thanh-vien-rut-gon',
  handover: 'ban-giao',
  'hold-confirmation': 'xac-nhan-giu-cho',
  'members-by-group': 'ds-khach-theo-nhom',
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
  return Number(value ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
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
  const withTickets = model.members.some((member) => member.ticketNumber);
  const rows = model.members.map((member, index) =>
    short
      ? [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday))]
      : [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday)), cell(member.passengerType), cell(member.identityNumber), ...(withTickets ? [cell(member.ticketNumber ?? null)] : []), cell(member.nationality), cell(member.phone), cell(member.note)],
  );
  const headers = short ? ['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh'] : ['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Loại khách', 'CCCD / hộ chiếu', ...(withTickets ? ['Số vé'] : []), 'Quốc tịch', 'Điện thoại', 'Ghi chú'];
  return `${header(model)}<h2>Danh sách (${model.members.length} khách)</h2>${table(headers, rows)}`;
}

const HOLD_STATUS: Record<OrderTourHoldGroup['status'], string> = {
  HOLDING: 'Giữ chỗ',
  DEPOSITED: 'Đã cọc',
  CONFIRMED: 'Xác nhận',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Hết hạn',
};

function dateTime(value?: string | null) {
  if (!value) return '-';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

function activeHoldGroups(model: OrderTourDocumentsModel, groupId?: string) {
  const groups = model.holdGroups ?? [];
  if (groupId) return groups.filter((group) => group.id === groupId);
  return groups.filter((group) => group.status === 'HOLDING' || group.status === 'DEPOSITED' || group.status === 'CONFIRMED');
}

function holdGroupPax(group: OrderTourHoldGroup) {
  return `${group.adultQty} NL / ${group.childQty} TE / ${group.infantQty} EB`;
}

function holdConfirmationPage(model: OrderTourDocumentsModel, group: OrderTourHoldGroup) {
  const o = model.order;
  const lines: string[][] = [];
  const priceLine = (label: string, quantity: number, price: number) => {
    if (quantity > 0) lines.push([cell(label), num(qty(quantity)), num(money(price)), num(money(quantity * price))]);
  };
  priceLine('Người lớn', group.adultQty, group.adultPrice);
  priceLine('Trẻ em', group.childQty, group.childPrice);
  priceLine('Em bé', group.infantQty, group.infantPrice);
  if (group.surcharge) lines.push([cell('Phụ thu'), '', '', num(money(group.surcharge))]);
  if (group.discount) lines.push([cell('Giảm giá'), '', '', num(`-${money(group.discount)}`)]);
  const remaining = Math.max(group.amount - group.paidAmount, 0);
  const depositOwed = Math.max(group.depositRequired - group.paidAmount, 0);
  const members = model.members.filter((member) => member.holdGroupId === group.id);
  return `<table class="documentBlocks"><tbody><tr>
      <td><table class="infoTable"><tbody>${info('Mã nhóm', group.code)}${info('Khách hàng', group.customerName ?? group.contactName)}${info('Đại lý', group.agencyName)}${info('Người liên hệ', group.contactName)}${info('Điện thoại', group.contactPhone)}${info('Email', group.contactEmail)}</tbody></table></td>
      <td><table class="infoTable"><tbody>${info('Tour', o.name)}${info('Mã tour', o.tourCode)}${info('Hành trình', o.route)}${info('Ngày đi', date(o.startDate))}${info('Ngày về', date(o.endDate))}${info('Trạng thái', HOLD_STATUS[group.status])}</tbody></table></td>
    </tr></tbody></table>
    <h2>Số chỗ và giá (${escapeHtml(holdGroupPax(group))})</h2>
    ${table(['Hạng mục', 'Số lượng', 'Đơn giá', 'Thành tiền'], lines, [escapeHtml('Tổng cộng'), '', '', num(money(group.amount))])}
    <h2>Thanh toán</h2>
    <table class="infoTable totals"><tbody>${info('Tiền cọc yêu cầu', money(group.depositRequired))}${info('Đã thanh toán', money(group.paidAmount))}${info('Còn phải cọc', money(depositOwed))}${info('Còn phải thanh toán', money(remaining))}${info('Hạn giữ chỗ', dateTime(group.holdUntil))}${info('Hạn đặt cọc', dateTime(group.depositDeadline))}</tbody></table>
    ${members.length ? `<h2>Danh sách khách (${members.length})</h2>${table(['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Loại khách'], members.map((member, index) => [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday)), cell(member.passengerType)]))}` : ''}
    ${group.note ? `<div class="note"><strong>Ghi chú</strong><p>${multiline(group.note)}</p></div>` : ''}
    <p class="muted">Chỗ chỉ được giữ đến hạn giữ chỗ nêu trên. Quá hạn mà chưa đặt cọc, hệ thống tự trả chỗ.</p>
    ${signatures([['Khách hàng / đại lý', group.contactName], ['Nhân viên bán', group.salesOwner ?? o.createdBy]])}`;
}

const PAYMENT_METHODS: Record<string, string> = { CASH: 'Tiền mặt', BANK_TRANSFER: 'Chuyển khoản', CARD: 'Thẻ', QR: 'QR', OFFSET: 'Cấn trừ', OTHER: 'Khác' };

/** Payment request to the customer (đề nghị thanh toán): what the order costs, what was paid, what is due and where to pay. */
function paymentRequestBody(model: OrderTourDocumentsModel) {
  const o = model.order;
  const s = model.summary;
  const c = model.company;
  const companyBlock = c && (c.legalName || c.name)
    ? `<table class="infoTable"><tbody>${info('Đơn vị', c.legalName || c.name)}${info('Địa chỉ', c.address)}${info('Điện thoại', c.phone)}${info('Email', c.email)}${info('Mã số thuế', c.taxCode)}</tbody></table>`
    : '';
  const receipts = model.receipts ?? [];
  const history = receipts.length
    ? `<h2>Các lần đã thanh toán</h2>${table(['Phiếu thu', 'Ngày', 'Hình thức', 'Số tiền'], receipts.map((row) => [cell(row.code), cell(date(row.date)), cell(PAYMENT_METHODS[row.method] ?? row.method), num(money(row.amount))]), ['Tổng đã thanh toán', '', '', num(money(s.paidAmount))])}`
    : '';
  const transferNote = [o.systemCode, o.customerName].filter(Boolean).join(' ');
  return `${companyBlock}
    <p>Kính gửi: <strong>${cell(o.customerName || o.agencyName || 'Quý khách')}</strong>${o.agencyName && o.customerName ? ` (${cell(o.agencyName)})` : ''}</p>
    <p>Chúng tôi xin gửi đề nghị thanh toán cho dịch vụ dưới đây.</p>
    ${header(model)}
    <h2>Chi tiết dịch vụ</h2>
    ${revenueTable(model)}
    <h2>Số tiền đề nghị thanh toán</h2>
    <table class="infoTable totals"><tbody>${info(`Tổng giá trị (${o.currency})`, money(s.totalRevenue))}${info('Đã thanh toán', money(s.paidAmount))}${info('Số tiền đề nghị thanh toán', money(s.remainingRevenue))}${o.startDate ? info('Hạn thanh toán', `Trước ngày khởi hành ${date(o.startDate)}`) : ''}</tbody></table>
    ${history}
    <h2>Thông tin chuyển khoản</h2>
    <table class="infoTable"><tbody>${info('Tài khoản', c?.bankAccount || 'Theo thông tin nhân viên bán gửi')}${info('Đơn vị thụ hưởng', c?.legalName || c?.name)}${info('Nội dung chuyển khoản', transferNote)}</tbody></table>
    <p class="muted">Quý khách vui lòng ghi đúng nội dung chuyển khoản để chúng tôi đối soát nhanh. Mọi thắc mắc xin liên hệ nhân viên phụ trách${c?.phone ? ` hoặc số ${cell(c.phone)}` : ''}.</p>
    ${signatures([['Khách hàng', o.customerName], ['Nhân viên bán', o.createdBy]])}`;
}

/** Suppliers that have service lines on this order, in line order (for the booking request picker). */
export function orderSuppliers(model: OrderTourDocumentsModel) {
  const seen = new Map<string, NonNullable<SupplierLabel>>();
  for (const item of model.operationItems) if (item.supplier && !seen.has(item.supplier.id)) seen.set(item.supplier.id, item.supplier);
  return [...seen.values()];
}

/** Booking request to one supplier (đặt dịch vụ): its service lines on this order, the group and who to call. */
function supplierBookingPage(model: OrderTourDocumentsModel, supplier: NonNullable<SupplierLabel>) {
  const o = model.order;
  const c = model.company;
  const items = model.operationItems.filter((item) => item.supplier?.id === supplier.id);
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return `<table class="documentBlocks"><tbody><tr>
      <td><table class="infoTable"><tbody>${info('Kính gửi', supplier.name)}${info('Người liên hệ', supplier.contactPerson)}${info('Điện thoại', supplier.phone)}${info('Email', supplier.email)}</tbody></table></td>
      <td><table class="infoTable"><tbody>${info('Bên đặt', c?.legalName || c?.name)}${info('Điều hành', o.operatorOwner)}${info('Điện thoại', c?.phone)}${info('Email', c?.email)}</tbody></table></td>
    </tr></tbody></table>
    <table class="infoTable"><tbody>${info('Mã đơn / tour', [o.systemCode, o.tourCode].filter(Boolean).join(' / '))}${info('Tên tour', o.name)}${info('Ngày đi - về', `${date(o.startDate)} - ${date(o.endDate)}`)}${info('Số khách', pax(model))}${info('Hướng dẫn viên', model.guides.map((guide) => [guide.guideName, guide.phone].filter(Boolean).join(' ')).filter(Boolean).join(', '))}</tbody></table>
    <h2>Dịch vụ đề nghị đặt</h2>
    ${table(['Dịch vụ', 'Ngày sử dụng', 'Số lượng', 'Đơn giá', 'VAT %', 'Thành tiền', 'Mã booking', 'Ghi chú'], items.map((item) => [`<strong>${cell(item.serviceName ?? item.serviceType)}</strong>${item.serviceName && item.serviceType ? `<br><span class="muted">${cell(item.serviceType)}</span>` : ''}`, cell(date(item.serviceDate)), num(qty(item.quantity)), num(money(item.netPrice)), num(qty(item.vat)), num(money(item.amount)), cell(item.bookingCode), cell(item.note)]), ['Tổng cộng', '', '', '', '', num(money(total)), '', ''])}
    <p>Đề nghị Quý đối tác xác nhận dịch vụ và gửi lại mã booking qua email hoặc điện thoại của bên đặt.</p>
    ${signatures([['Nhà cung cấp xác nhận', supplier.contactPerson ?? null], ['Điều hành', o.operatorOwner]])}`;
}

function supplierBookingBody(model: OrderTourDocumentsModel, supplierId?: string) {
  const suppliers = orderSuppliers(model).filter((supplier) => !supplierId || supplier.id === supplierId);
  if (!suppliers.length) return `${header(model)}<p class="muted">Đơn chưa có dịch vụ gắn nhà cung cấp.</p>`;
  return suppliers.map((supplier, index) => `${index ? '<div class="pageBreak"></div>' : ''}${supplierBookingPage(model, supplier)}`).join('');
}

function holdConfirmationBody(model: OrderTourDocumentsModel, groupId?: string) {
  const groups = activeHoldGroups(model, groupId);
  if (!groups.length) return `${header(model)}<p class="muted">Chưa có nhóm giữ chỗ còn hiệu lực.</p>`;
  return groups.map((group, index) => `${index ? '<div class="pageBreak"></div>' : ''}${holdConfirmationPage(model, group)}`).join('');
}

function membersByGroupBody(model: OrderTourDocumentsModel) {
  const groups = activeHoldGroups(model);
  const known = new Set(groups.map((group) => group.id));
  const sections = groups.map((group) => {
    const members = model.members.filter((member) => member.holdGroupId === group.id);
    const title = `${group.code} · ${group.contactName}${group.agencyName ? ` (${group.agencyName})` : ''} · ${holdGroupPax(group)} · ${HOLD_STATUS[group.status]}`;
    return `<h2>${escapeHtml(title)} · ${members.length} khách</h2>${table(['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Loại khách', 'CCCD / hộ chiếu', 'Điện thoại'], members.map((member, index) => [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday)), cell(member.passengerType), cell(member.identityNumber), cell(member.phone)]))}`;
  });
  const loose = model.members.filter((member) => !member.holdGroupId || !known.has(member.holdGroupId));
  if (loose.length) sections.push(`<h2>Chưa gắn nhóm · ${loose.length} khách</h2>${table(['STT', 'Họ và tên', 'Giới tính', 'Ngày sinh', 'Loại khách'], loose.map((member, index) => [num(String(index + 1)), cell(member.fullName), cell(member.gender), cell(date(member.birthday)), cell(member.passengerType)]))}`);
  return `${header(model)}${sections.join('') || '<p class="muted">Chưa có nhóm giữ chỗ còn hiệu lực.</p>'}`;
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
  .pageBreak { page-break-before: always; break-before: page; height: 0; }
  .generated { margin-top: 18px; font-size: 9px; text-align: right; }
  @media print { body { print-color-adjust: exact; -webkit-print-color-adjust: exact; } }
`;

export type OrderTourDocumentOptions = { holdGroupId?: string; supplierId?: string };

export function orderTourDocumentHtml(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, options: OrderTourDocumentOptions = {}) {
  let body: string;
  if (kind === 'tour-order') body = tourOrderBody(model);
  else if (kind === 'payment-request') body = paymentRequestBody(model);
  else if (kind === 'supplier-booking') body = supplierBookingBody(model, options.supplierId);
  else if (kind === 'hold-confirmation') body = holdConfirmationBody(model, options.holdGroupId);
  else if (kind === 'members-by-group') body = membersByGroupBody(model);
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

export function orderTourDocumentFileName(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, options: OrderTourDocumentOptions = {}) {
  const base = model.order.systemCode
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const group = options.holdGroupId ? model.holdGroups?.find((entry) => entry.id === options.holdGroupId)?.code : null;
  const supplier = options.supplierId ? orderSuppliers(model).find((entry) => entry.id === options.supplierId) : null;
  const supplierTag = supplier ? (supplier.supplierCode || supplier.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') : '';
  const groupSuffix = group ? `-${group.replace(/[^a-zA-Z0-9_-]+/g, '-')}` : supplierTag ? `-${supplierTag}` : '';
  return `${base || 'don-hang'}-${FILE_SUFFIX[kind]}${groupSuffix}.doc`;
}

export function downloadOrderTourDocument(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, options: OrderTourDocumentOptions = {}) {
  const blob = new Blob(['﻿', orderTourDocumentHtml(model, kind, options)], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = orderTourDocumentFileName(model, kind, options);
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    URL.revokeObjectURL(url);
  }
}

export function printOrderTourDocument(popup: Window, model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, options: OrderTourDocumentOptions = {}) {
  popup.document.open();
  try {
    popup.document.write(orderTourDocumentHtml(model, kind, options));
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
