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
for (const field of ['taxCode', 'bankAccountNumber', 'bankAccountName', 'pricePolicy', 'debtNote']) {
  expect(!helper.includes(field), `helper must not expose supplier field ${field}`);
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
const { orderTourDocumentHtml, orderTourDocumentFileName, ORDER_TOUR_DOCUMENT_KINDS } = mod.exports;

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
    { id: 'c1', serviceType: 'Xe', serviceName: null, bookingCode: 'BK1', serviceDate: '2026-12-11T00:00:00.000Z', quantity: 1, netPrice: 4000000, vat: 0, amount: 4000000, status: 'CONFIRMED', note: null, supplier: { id: 'sup1', supplierCode: 'X1', name: 'Nhà xe 1' } },
    { id: 'c2', serviceType: 'Khách sạn', serviceName: 'Phòng đôi', bookingCode: null, serviceDate: null, quantity: 2, netPrice: 1500000, vat: 0, amount: 3000000, status: 'WAITING', note: null, supplier: { id: 'sup2', supplierCode: null, name: 'KS X' } },
  ],
  supplierPaid: { sup1: 2000000 },
  members: [{ id: 'm1', fullName: 'Nguyễn Văn A', gender: 'Nam', birthday: '1990-01-02T00:00:00.000Z', phone: '0901', identityNumber: '0123', nationality: 'VN', passengerType: 'ADULT', note: null }],
};

expect(ORDER_TOUR_DOCUMENT_KINDS.length === 7, 'expected 7 document kinds');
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

if (failures.length) {
  console.error('FAIL_ORDERS_TOUR_DOCUMENTS_CONTRACT');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log('TEST_ORDERS_TOUR_DOCUMENTS_CONTRACT_OK');
