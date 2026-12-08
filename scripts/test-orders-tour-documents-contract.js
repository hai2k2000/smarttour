// Contract + render check for order tour documents (lệnh điều tour, quyết toán, DS thành viên, bàn giao).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const controller = read('apps/api/src/modules/orders/orders.controller.ts');
const helper = read('apps/api/src/modules/orders/order-tour-documents.ts');
const client = read('apps/web/app/orders/[type]/OrdersClient.tsx');
const actions = read('apps/web/app/orders/[type]/OrderTourDocumentActions.tsx');

const route = controller.indexOf("@Get(':type/:id/tour-documents')");
expect(route >= 0, 'controller must expose GET :type/:id/tour-documents');
expect(route < controller.indexOf("@Get(':type/:id')"), 'tour-documents route must come before the dynamic detail route');
expect(controller.slice(route, route + 200).includes("@RequirePermissions('order.view', 'order.export')"), 'tour-documents must require order.view and order.export');
expect(helper.includes('branchDepartmentScopeWhere'), 'lookup must keep branch/department data scope');
expect(helper.includes('deletedAt: null'), 'lookup must skip soft-deleted orders');
expect(helper.includes('approvalStatus: FinanceApprovalStatus.APPROVED'), 'supplier paid totals must only count approved payments');
// Supplier rows only carry id/code/name; the company block (our own tax code, bank account) is fine for customer documents.
const supplierSelectLine = helper.split('\n').find((line) => line.startsWith('const supplierSelect')) || '';
const helperWithoutCompany = helper.replace(/const company = await prisma\.companySetting[\s\S]*?\}\);/, '');
for (const field of ['taxCode', 'bankAccountNumber', 'bankAccountName', 'pricePolicy', 'debtNote']) {
  expect(!supplierSelectLine.includes(field) && !helperWithoutCompany.includes(field), `helper must not expose supplier field ${field}`);
}
expect(client.includes('<OrderTourDocumentActions'), 'OrdersClient must render tour document actions');
expect(actions.includes("can('order.view')") && actions.includes("can('order.export')"), 'actions must check order.view and order.export');
expect(actions.includes("cache: 'no-store'"), 'actions must fetch fresh persisted data');

// Render every layout from a sample model.
const source = read('apps/web/app/orders/[type]/order-tour-documents.ts');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(compiled, {
  module: mod,
  exports: mod.exports,
  require: (name) => {
    if (name === '../../i18n') return { viStatus: (value) => `vi:${value}` };
    throw new Error(`unexpected require ${name}`);
  },
});
const { orderTourDocumentHtml, orderTourDocumentFileName, ORDER_TOUR_DOCUMENT_KINDS, orderTourDocumentKinds } = mod.exports;

const model = {
  version: 1,
  generatedAt: '2026-12-08T10:00:00.000Z',
  order: {
    id: 'o1', type: 'LANDTOUR', systemCode: 'S2-1226/DTB 01', tourCode: 'DTB', name: 'Đông Tây Bắc <script>', route: 'HN - HG', startDate: '2026-12-11T00:00:00.000Z', endDate: '2026-12-15T00:00:00.000Z',
    status: 'UPCOMING', currency: 'VND', createdBy: 'Sale A', branch: null, department: null, customerName: 'Khách A', customerPhone: '0900', agencyName: null,
    operatorOwner: 'ĐH B', approver: 'GĐ C', adultQty: 2, childQty: 1, infantQty: 0, quantity: 3, transportType: 'Xe 16 chỗ', pickupPoint: 'Hồ Gươm', dropoffPoint: null,
    settledAt: null, note: 'Ghi chú\ndòng 2', handoverRequest: 'Gọi khách',
  },
  summary: { totalRevenue: 10000000, paidAmount: 4000000, remainingRevenue: 6000000, totalCost: 7000000, paidCost: 2000000, remainingCost: 5000000, profit: 3000000, commission: 0 },
  guides: [{ id: 'g1', guideName: 'HDV D', phone: '0911', language: 'VI', note: null }],
  itineraries: [{ id: 'i1', dayNo: 1, title: 'Hà Nội - Hà Giang', content: 'Đi xe', destination: null, meals: 'Trưa, tối', hotel: 'KS X', restaurant: null, note: null }],
  handoverItems: [{ id: 'h1', itemName: 'Cờ đoàn', quantity: 1, note: null }],
  salesItems: [{ id: 's1', serviceType: 'Tour', description: 'Giá tour', quantity: 3, serviceCount: 1, unitPrice: 3333333, vat: 0, amount: 10000000, note: null }],
  operationItems: [
    { id: 'c1', serviceType: 'Xe', serviceName: null, bookingCode: 'BK1', serviceDate: '2026-12-11T00:00:00.000Z', quantity: 1, netPrice: 4000000, vat: 0, amount: 4000000, status: 'CONFIRMED', note: null, supplier: { id: 'sup1', supplierCode: 'X1', name: 'Nhà xe 1', contactPerson: 'Anh Xe', phone: '0988', email: 'xe@example.test' } },
    { id: 'c2', serviceType: 'Khách sạn', serviceName: 'Phòng đôi', bookingCode: null, serviceDate: null, quantity: 2, netPrice: 1500000, vat: 0, amount: 3000000, status: 'WAITING', note: null, supplier: { id: 'sup2', supplierCode: null, name: 'KS X' } },
  ],
  supplierPaid: { sup1: 2000000 },
  company: { name: 'DiDi', legalName: 'Công ty DiDi', address: 'Hà Nội', phone: '0982', email: 'a@b.vn', website: null, taxCode: '0101', bankAccount: '123 - VCB' },
  receipts: [{ code: 'PT-01', date: '2026-12-01T00:00:00.000Z', method: 'BANK_TRANSFER', amount: 4000000 }],
  members: [{ id: 'm1', fullName: 'Nguyễn Văn A', gender: 'Nam', birthday: '1990-01-02T00:00:00.000Z', phone: '0901', identityNumber: '0123', nationality: 'VN', passengerType: 'ADULT', note: null }],
};

expect(ORDER_TOUR_DOCUMENT_KINDS.length === 11, 'expected 11 document kinds');
expect(orderTourDocumentKinds('landtours').length === 9, 'non-FIT orders must not offer hold group documents');
expect(orderTourDocumentKinds('fit-tours').some((entry) => entry.kind === 'hold-confirmation'), 'FIT orders must offer hold confirmation');
const booking = orderTourDocumentHtml(model, 'supplier-booking', { supplierId: 'sup1' });
expect(booking.includes('ĐỀ NGHỊ ĐẶT DỊCH VỤ') && booking.includes('Nhà xe 1') && booking.includes('BK1'), 'supplier booking must show that supplier and its lines');
expect(!booking.includes('Phòng đôi') && !booking.includes('KS X</strong>'), 'supplier booking for one supplier must not show other suppliers lines');
expect(!booking.includes('Tổng thu') && !booking.includes('Lợi nhuận') && !booking.includes('10.000.000'), 'supplier booking must not show revenue or profit');
expect(orderTourDocumentHtml(model, 'supplier-booking').includes('pageBreak'), 'booking without a supplier picks every supplier, one page each');
expect(orderTourDocumentFileName(model, 'supplier-booking', { supplierId: 'sup1' }).endsWith('-dat-dich-vu-X1.doc'), 'booking file name carries the supplier code');
expect(read('apps/api/src/modules/orders/order-emails.ts').includes("'supplier-booking',"), 'supplier booking must be emailable');
const paymentRequest = orderTourDocumentHtml(model, 'payment-request');
expect(paymentRequest.includes('ĐỀ NGHỊ THANH TOÁN') && paymentRequest.includes('Số tiền đề nghị thanh toán') && paymentRequest.includes('6.000.000'), 'payment request must show the amount due');
expect(paymentRequest.includes('PT-01') && paymentRequest.includes('Chuyển khoản'), 'payment request must list approved receipts');
expect(paymentRequest.includes('123 - VCB') && paymentRequest.includes('S2-1226/DTB 01 Khách A'), 'payment request must show bank account and transfer note');
expect(!paymentRequest.includes('Tổng chi') && !paymentRequest.includes('Lợi nhuận'), 'payment request goes to the customer: no cost or profit');
expect(read('apps/api/src/modules/orders/order-emails.ts').includes("'payment-request',"), 'payment request must be emailable');
for (const { kind } of ORDER_TOUR_DOCUMENT_KINDS) {
  const html = orderTourDocumentHtml(model, kind);
  expect(!html.includes('<script>'), `${kind}: order name must be escaped`);
  expect(html.includes('Đông Tây Bắc &lt;script&gt;'), `${kind}: header must show the order name`);
  expect(orderTourDocumentFileName(model, kind).endsWith('.doc'), `${kind}: file name must end with .doc`);
}
const tourOrder = orderTourDocumentHtml(model, 'tour-order');
expect(tourOrder.includes('LỆNH ĐIỀU TOUR') && tourOrder.includes('HDV D') && tourOrder.includes('Ngày 1') && tourOrder.includes('BK1'), 'tour order must list guide, itinerary and booked services');
const bySupplier = orderTourDocumentHtml(model, 'settlement-by-supplier');
expect(bySupplier.includes('Nhà xe 1') && bySupplier.includes((2000000).toLocaleString('vi-VN')), 'supplier settlement must show approved paid amount');
expect(bySupplier.includes((5000000).toLocaleString('vi-VN')), 'supplier settlement must show remaining payable total');
const byService = orderTourDocumentHtml(model, 'settlement-by-service');
expect(byService.includes('Khách sạn') && byService.includes('%'), 'service settlement must group by service type with share');
const settlement = orderTourDocumentHtml(model, 'settlement');
expect(settlement.includes('30%'), 'settlement must show profit margin');
const short = orderTourDocumentHtml(model, 'members-short');
expect(short.includes('Nguyễn Văn A') && !short.includes('0123'), 'short member list must hide identity numbers');
expect(orderTourDocumentHtml(model, 'members').includes('0123'), 'full member list must show identity numbers');
expect(orderTourDocumentFileName(model, 'tour-order') === 'S2-1226-DTB-01-lenh-dieu-tour.doc', 'file name must be ASCII safe');

const holdGroup = (id, code, status, extra = {}) => ({
  id, code, customerName: null, agencyName: 'Đại lý <b>', contactName: `Liên hệ ${code}`, contactPhone: '0988', contactEmail: null,
  adultQty: 2, childQty: 1, infantQty: 0, adultPrice: 2000000, childPrice: 1000000, infantPrice: 0, surcharge: 200000, discount: 0,
  amount: 5200000, depositRequired: 2000000, paidAmount: 0, holdUntil: '2026-12-09T05:00:00.000Z', depositDeadline: null, status, salesOwner: 'Sale A', note: null, ...extra,
});
const fitModel = {
  ...model,
  holdGroups: [holdGroup('hg1', 'G01', 'DEPOSITED', { paidAmount: 2000000 }), holdGroup('hg2', 'G02', 'CANCELLED'), holdGroup('hg3', 'G03', 'HOLDING')],
  members: [
    { ...model.members[0], holdGroupId: 'hg1' },
    { id: 'm2', fullName: 'Trần Thị B', gender: 'Nữ', birthday: null, phone: null, identityNumber: '0456', nationality: 'VN', passengerType: 'CHILD', note: null, holdGroupId: null },
  ],
};
const confirmAll = orderTourDocumentHtml(fitModel, 'hold-confirmation');
expect(confirmAll.includes('G01') && confirmAll.includes('G03') && !confirmAll.includes('Liên hệ G02'), 'hold confirmation must cover active groups only');
expect(confirmAll.includes('pageBreak'), 'each group confirmation must start on a new page');
expect(!confirmAll.includes('<b>') && confirmAll.includes('Đại lý &lt;b&gt;'), 'hold confirmation must escape agency name');
const confirmOne = orderTourDocumentHtml(fitModel, 'hold-confirmation', { holdGroupId: 'hg1' });
expect(confirmOne.includes('G01') && !confirmOne.includes('Liên hệ G03') && confirmOne.includes('Nguyễn Văn A'), 'single group confirmation must show that group and its members');
expect(confirmOne.includes((3200000).toLocaleString('vi-VN')), 'confirmation must show the remaining amount');
expect(orderTourDocumentFileName(fitModel, 'hold-confirmation', { holdGroupId: 'hg1' }) === 'S2-1226-DTB-01-xac-nhan-giu-cho-G01.doc', 'group confirmation file name must carry the group code');
const byGroup = orderTourDocumentHtml(fitModel, 'members-by-group');
expect(byGroup.includes('G01') && byGroup.includes('Nguyễn Văn A') && byGroup.includes('Chưa gắn nhóm') && byGroup.includes('Trần Thị B'), 'member list by group must split members by group and list ungrouped ones');
expect(!byGroup.includes('Liên hệ G02'), 'member list by group must skip cancelled groups');

if (failures.length) {
  console.error('FAIL_ORDERS_TOUR_DOCUMENTS_CONTRACT');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log('TEST_ORDERS_TOUR_DOCUMENTS_CONTRACT_OK');
