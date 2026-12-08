// Contract for invoice requests from an order (TourKit "yêu cầu hóa đơn").
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const finance = read('apps/api/src/modules/finance/finance.service.ts');
const invoiceWhere = finance.slice(finance.indexOf('private invoiceWhere('), finance.indexOf('private invoiceScopeWhere('));
expect(invoiceWhere.includes('...(query.orderId ? { orderId: query.orderId } : {})'), 'invoice list must filter by orderId');

const file = 'apps/web/app/orders/[type]/OrderInvoiceRequests.tsx';
const source = read(file);
expect(source.includes("can('finance.invoice.create')") && source.includes("can('finance.invoice.view')"), 'invoice request must follow finance invoice permissions');
expect(source.includes('`${API_URL}/api/finance/invoices`') && source.includes('orderId: order.id') && source.includes('Yêu cầu xuất hóa đơn từ đơn'), 'request must create a draft invoice linked to the order');
expect(read('apps/web/app/orders/[type]/OrdersClient.tsx').includes('<OrderInvoiceRequests'), 'order form must show the invoice block');

const helper = source.slice(source.indexOf('export function invoiceItemsFromSales'), source.indexOf('const itemTotal'));
const out = ts.transpileModule(`const num = (value) => { const parsed = Number(value ?? 0); return Number.isFinite(parsed) ? parsed : 0; };\n${helper}`, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(out, { module: mod, exports: mod.exports, Number, Math, String });
const items = mod.exports.invoiceItemsFromSales([
  { serviceType: 'Phòng', description: 'Deluxe', quantity: 2, serviceCount: 3, unitPrice: 1500000, vat: 8 },
  { serviceType: 'Phụ thu', unitPrice: 0 },
]);
expect(items.length === 1 && items[0].itemName === 'Phòng - Deluxe' && items[0].quantity === '6' && items[0].taxRate === '8', `invoice lines from sales wrong: ${JSON.stringify(items)}`);

if (failures.length) {
  console.error('Order invoice request contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order invoice request contract passed.');
