// Contract + build check for Excel export of order documents (TourKit: xuất Excel phiếu điều hành, chiết tính tour).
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

function load(file, requireMap) {
  const compiled = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(compiled, { module: mod, exports: mod.exports, TextEncoder, DataView, ArrayBuffer, Uint8Array, Uint32Array, require: (name) => {
    if (requireMap[name]) return requireMap[name];
    throw new Error(`unexpected require ${name}`);
  } });
  return mod.exports;
}

const writer = load('apps/web/app/xlsx-writer.ts', {});
const i18n = { viStatus: (value) => `vi:${value}` };
const docs = load('apps/web/app/orders/[type]/order-tour-documents.ts', { '../../i18n': i18n });
const sheets = load('apps/web/app/orders/[type]/order-tour-sheets.ts', { '../../i18n': i18n, './order-tour-documents': docs });

// The xlsx is a valid ZIP: local header first, end-of-central-directory last, every part present.
const bytes = writer.buildXlsx([{ name: 'Chiết tính: tour', rows: [['Tên', 'Số tiền'], ['Xe <16> & "chỗ"', 8000000]], boldRows: [0], widths: [20, 12] }]);
const text = Buffer.from(bytes).toString('latin1');
expect(bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4, 'xlsx must start with a ZIP local header');
expect(Buffer.from(bytes.slice(-22, -18)).readUInt32LE(0) === 0x06054b50, 'xlsx must end with the ZIP end record');
for (const part of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']) expect(text.includes(part), `xlsx must contain ${part}`);
const utf8 = Buffer.from(bytes).toString('utf8');
expect(utf8.includes('Xe &lt;16&gt; &amp; &quot;chỗ&quot;'), 'cell text must be XML-escaped');
expect(utf8.includes('<v>8000000</v>'), 'numbers must stay numeric');
expect(!utf8.includes('name="Chiết tính: tour"'), 'sheet names must drop characters Excel forbids');

const model = {
  version: 1, generatedAt: '2026-12-08T10:00:00.000Z',
  order: { id: 'o1', type: 'LANDTOUR', systemCode: 'LT 01', tourCode: null, name: 'Hà Giang', route: null, startDate: '2026-12-21T00:00:00.000Z', endDate: null, status: 'UPCOMING', currency: 'VND', createdBy: null, branch: null, department: null, customerName: 'Khách A', customerPhone: null, agencyName: null, operatorOwner: null, approver: null, adultQty: 10, childQty: 0, infantQty: 0, quantity: 10, transportType: null, pickupPoint: null, dropoffPoint: null, settledAt: null, note: null, handoverRequest: null },
  summary: { totalRevenue: 30000000, paidAmount: 0, remainingRevenue: 30000000, totalCost: 9500000, paidCost: 0, remainingCost: 9500000, profit: 20500000, commission: 0 },
  guides: [], itineraries: [], handoverItems: [], members: [],
  salesItems: [{ id: 's1', serviceType: 'Tour', description: null, quantity: 10, serviceCount: 1, unitPrice: 3000000, vat: 0, amount: 30000000, note: null }],
  operationItems: [
    { id: 'c1', serviceType: 'Xe', serviceName: 'Xe 16 chỗ', bookingCode: null, serviceDate: null, quantity: 2, netPrice: 4000000, vat: 0, amount: 8000000, status: 'WAITING', note: null, supplier: { id: 'x', supplierCode: 'NX', name: 'Nhà xe' } },
    { id: 'c2', serviceType: 'Ăn', serviceName: 'Set trưa', bookingCode: null, serviceDate: null, quantity: 10, netPrice: 150000, vat: 0, amount: 1500000, status: 'WAITING', note: null, supplier: { id: 'r', supplierCode: null, name: 'Nhà hàng' } },
  ],
  supplierPaid: {},
};
const flat = (list) => list.flatMap((sheet) => sheet.rows.flat());
const operation = flat(sheets.orderTourDocumentSheets(model, 'tour-order'));
expect(operation.includes('PHIẾU ĐIỀU HÀNH DỊCH VỤ') && operation.includes(9500000) && operation.includes('vi:WAITING'), 'operation sheet must list services, total cost and translated status');
const costing = flat(sheets.orderTourDocumentSheets(model, 'settlement'));
expect(costing.includes(30000000) && costing.includes(20500000) && costing.includes(68.3), 'costing sheet must carry revenue, profit and margin as numbers');
const bySupplier = flat(sheets.orderTourDocumentSheets(model, 'settlement-by-supplier'));
expect(bySupplier.includes('Nhà xe') && bySupplier.includes('Nhà hàng'), 'by-supplier costing must group by supplier');
const booking = flat(sheets.orderTourDocumentSheets(model, 'supplier-booking', { supplierId: 'x' }));
expect(booking.includes(8000000) && !booking.includes(1500000) && !booking.includes(30000000), 'supplier booking sheet must only hold that supplier and no revenue');
for (const { kind } of docs.ORDER_TOUR_DOCUMENT_KINDS) expect(sheets.orderTourDocumentSheets(model, kind).length >= (kind === 'supplier-booking' ? 1 : 1), `${kind} must have an Excel layout`);
expect(sheets.orderTourSheetFileName(model, 'settlement') === 'LT-01-quyet-toan.xlsx', 'Excel file name must mirror the Word one');

const actions = read('apps/web/app/orders/[type]/OrderTourDocumentActions.tsx');
expect(actions.includes("onClick={() => run('excel')}") && actions.includes('downloadXlsx(orderTourSheetFileName(model, kind, options), sheets);'), 'document actions must offer Excel');
const pkg = read('apps/web/package.json');
expect(!/"(xlsx|exceljs)"/.test(pkg), 'Excel export uses the built-in writer, no spreadsheet package');

if (failures.length) {
  console.error('Order Excel export contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order Excel export contract passed.');
