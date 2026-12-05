const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const dto = read('apps/api/src/modules/finance/dto/finance-query.dto.ts');
const service = read('apps/api/src/modules/finance/finance.service.ts');
const controller = read('apps/api/src/modules/finance/finance.controller.ts');
assert(dto.includes('categoryId') && dto.includes('@IsUUID()'), 'categoryId UUID validation');
assert(dto.includes('province') && dto.includes('@MaxLength(100)'), 'province max length validation');
assert(service.includes('categoryId: query.categoryId') && service.includes('province: { contains: query.province'), 'supplier filters');
assert(service.includes('supplier: { is: { AND: supplierFilters } }'), 'supplier filters use AND');
assert(service.includes('categoryName') && service.includes('province: supplier?.province'), 'supplier row fields');
assert(controller.includes("@Get('debt/suppliers/export')"), 'supplier export route');
assert(controller.includes("@RequirePermissions('finance.debt.view', 'finance.payment.export')"), 'supplier export permissions');
assert(controller.includes('text/csv; charset=utf-8'), 'csv header');
assert(controller.indexOf("@Get('debt/suppliers/export')") < controller.indexOf("@Post('debt/suppliers/:supplierId/adjustments')"), 'export route order');
assert(service.includes("'Còn nợ': row.balance") && !service.includes("'Con no'"), 'csv columns use Vietnamese with accents');

const page = fs.readFileSync('apps/web/app/supplier-debts/page.tsx', 'utf8');
const client = fs.readFileSync('apps/web/app/supplier-debts/SupplierDebtsClient.tsx', 'utf8');
const shell = fs.readFileSync('apps/web/app/AppShell.tsx', 'utf8');
assert(page.includes('Báo cáo công nợ nhà cung cấp') && page.includes('finance.debt.view'), 'page title and permission');
for (const label of ['Loại nhà cung cấp', 'Tỉnh thành', 'Còn nợ', 'Xuất CSV', 'Không có nhà cung cấp còn nợ.']) {
  assert(client.includes(label), 'client missing label: ' + label);
}
assert(client.includes('categoryId') && client.includes('province') && client.includes('supplierId'), 'client sends new filters');
assert(client.includes('/api/finance/debt/suppliers/export'), 'client exports through the API');
assert(shell.includes("href: '/supplier-debts'"), 'menu entry');
for (const [name, text] of [['page', page], ['client', client]]) {
  assert(!text.includes(String.raw`\u`), name + ' contains a unicode escape');
  assert(!/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=/g, '')), name + ' contains corrupted Vietnamese');
}

console.log('supplier debts contract: PASS');
