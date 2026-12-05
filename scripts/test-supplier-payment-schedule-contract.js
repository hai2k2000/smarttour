const fs = require('fs');

const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const controller = read('apps/api/src/modules/operation-vouchers/operation-vouchers.controller.ts');
const dto = read('apps/api/src/modules/operation-vouchers/dto/operation-voucher.dto.ts');
const service = read('apps/api/src/modules/operation-vouchers/operation-vouchers.service.ts');
const page = read('apps/web/app/supplier-payment-schedule/page.tsx');
const client = read('apps/web/app/supplier-payment-schedule/SupplierPaymentScheduleClient.tsx');
const vouchers = read('apps/web/app/operation-vouchers/OperationVouchersClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');

assert(controller.indexOf("@Get('payment-schedule')") < controller.indexOf("@Get(':id')"), 'payment-schedule route must be declared before :id');
assert(controller.includes("@RequirePermissions('finance.payment.view')"), 'view permission');
assert(controller.includes("@RequirePermissions('finance.payment.view', 'order.export')"), 'export permission');
assert(controller.includes('text/csv; charset=utf-8'), 'csv header');
assert(dto.includes('@IsIn(paymentScheduleLevels)') && dto.includes('@Max(500)'), 'dto validators');
assert(service.includes('payment-reminder-level'), 'service reuses payment-reminder-level helpers');
assert(service.includes('scopeWhere(where, user)'), 'service applies data scope');
assert(service.includes('aggregate'), 'summary uses aggregate');
assert(service.includes('paymentDeadline: { lt: todayStart }'), 'overdue covers every past due date, not only the SLA window');
assert(!service.includes("reminderRange('LEVEL1'"), 'overdue must not reuse the customer LEVEL1 window');
assert(!service.includes('Math.max(0, reminderDays'), 'level must use signed days so future due dates are not TODAY');

assert(page.includes('Lịch thanh toán nhà cung cấp') && page.includes('finance.payment.view'), 'page title and permission');
for (const label of ['Tổng cần thanh toán', 'Quá hạn', 'Đến hạn & 3 ngày tới', 'Đã thanh toán', 'Xuất CSV', 'Không có đợt thanh toán phù hợp.']) {
  assert(client.includes(label), 'client missing label: ' + label);
}
assert(!client.includes("'toPay'|'overdue'") && !client.includes('level: key'), 'cards must not send summary keys as level');
assert(vouchers.includes('useSearchParams') && vouchers.includes("searchParams.get('open')"), 'operation vouchers deep link');
assert(shell.includes("label: 'Lịch thanh toán NCC', href: '/supplier-payment-schedule'"), 'menu entry');

const corrupted = /[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]|\?\?[A-Za-zÀ-ỹ ]/;
for (const [file, text] of [['page', page], ['client', client], ['service', service], ['shell', shell]]) {
  // service.ts already had \u-escaped error messages before this task; they are valid JS strings.
  if (file !== 'service') assert(!text.includes(String.raw`\u`), file + ' contains a unicode escape');
  const stripped = text.replace(/\?\.|\?\?=|\? |\?[a-zA-Z]+=/g, '');
  assert(!corrupted.test(stripped), file + ' contains corrupted Vietnamese: ' + (stripped.match(corrupted) || [''])[0]);
}
for (const [file, text] of [['page', page], ['client', client]]) {
  for (const line of text.split('\n')) assert(line.length <= 200, file + ' has a line longer than 200 characters');
}

console.log('supplier payment schedule contract: PASS');
