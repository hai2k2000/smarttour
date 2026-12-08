// Contract + mapping check for "Tạo đơn hàng" from a tour quote (/quotes/tours convert).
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

const controller = read('apps/api/src/modules/quotes/quotes.controller.ts');
const service = read('apps/api/src/modules/quotes/quotes.service.ts');
const ordersService = read('apps/api/src/modules/orders/orders.service.ts');
const schema = read('prisma/schema.prisma');
const client = read('apps/web/app/quotes/tours/QuoteToursClient.tsx');

const route = controller.indexOf("@Post('tours/:id/convert')");
expect(route >= 0, 'controller must expose POST tours/:id/convert');
expect(controller.slice(route, route + 300).includes("@RequirePermissions('quote.manage', 'order.manage')"), 'convert must require quote.manage and order.manage');
expect(service.includes('this.orders.createInTransaction(tx,'), 'convert must create the order inside the quote transaction');
expect(service.includes("convertedOrderId: order.id"), 'convert must link the created order on the quote');
expect(service.includes("assertTourQuoteStatus(quote.status, ['APPROVED'], 'convert')"), 'only approved quotes can be converted');
expect(ordersService.includes('async createInTransaction('), 'OrdersService must expose createInTransaction');
expect(/convertedOrderId\s+String\?\s+@unique/.test(schema), 'TourQuote.convertedOrderId must be unique');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261208120000_tour_quote_converted_order/migration.sql')), 'migration for TourQuote.convertedOrderId must exist');
expect(client.includes('?open=${encodeURIComponent(convertedOrder.id)}'), 'quote form must link to the converted order');

// Mapping: run the pure mapper on a sample quote.
const source = read('apps/api/src/modules/quotes/tour-quote-order.ts');
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(compiled, { module: mod, exports: mod.exports, require: () => ({}), Date, Math, Number, String });
const { tourQuoteToOrderDto } = mod.exports;
const quote = {
  quoteCode: 'QT-1', tourCode: 'HN-HL', tourName: 'Ha Long', route: 'HN - HL', marketGroup: null, customerId: 'c1',
  customerName: 'Khach', customerPhone: null, customerEmail: null, customerAddress: null, customerNote: null, collaborator: null, operatorOwner: 'Op',
  paymentDate: null, departureDate: new Date('2027-01-10'), returnDate: new Date('2027-01-12'),
  adultQty: 10, childQty: 2, infantQty: 0, totalPax: 12,
  sellingPrice: 1730000, childSellingPrice: 1297500, infantSellingPrice: 346000,
  costItems: [
    { costType: 'COMMON', serviceType: 'Xe', description: 'Xe 29', unit: null, quantity: 1, serviceCount: 3, exchangeRate: 1, unitPrice: 3000000, vat: 0, note: null },
    { costType: 'PRIVATE', serviceType: 'An', description: 'An trua', unit: null, quantity: 1, serviceCount: 3, exchangeRate: 1, unitPrice: 150000, vat: 30000, note: null },
  ],
  itineraries: [{ dayNo: 1, title: 'D1', content: 'x' }, { dayNo: 2, title: 'D2', content: null }],
};
const dto = tourQuoteToOrderDto(quote);
const amount = (row, price) => row.quantity * row.serviceCount * row[price];
expect(dto.systemCode === 'ORD-QT-1' && dto.tourCode === 'HN-HL' && dto.customerId === 'c1', 'codes and customer must carry over');
expect(dto.salesItems.length === 2, 'infant line with 0 guests must be skipped');
expect(dto.salesItems.reduce((sum, row) => sum + amount(row, 'unitPrice'), 0) === 10 * 1730000 + 2 * 1297500, 'revenue must equal selling price x guests');
const budget = dto.budgetItems.reduce((sum, row) => sum + amount(row, 'netPrice'), 0);
expect(Math.abs(budget - (9000000 + 12 * 480000)) < 0.01, `estimate must match quote cost (got ${budget})`);
expect(!dto.operationItems, 'quote costs must go to the estimate, not to operation cost');
expect(dto.itineraries.length === 2, 'itinerary days must carry over');

if (failures.length) {
  console.error('Tour quote convert contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Tour quote convert contract passed.');
