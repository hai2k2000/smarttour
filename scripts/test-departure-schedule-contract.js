const fs = require('fs');
const assert = require('assert');
const read = file => fs.readFileSync(file, 'utf8');
const controller = read('apps/api/src/modules/order-center/order-center.controller.ts');
const service = read('apps/api/src/modules/order-center/order-center.service.ts');
const page = read('apps/web/app/departure-schedule/page.tsx');
const client = read('apps/web/app/departure-schedule/DepartureScheduleClient.tsx');
assert.match(controller, /Get\('departures'\)/);
assert.match(controller, /order.view/);
assert.match(service, /branchDepartmentScopeWhere/);
assert.match(service, /aggregate/);
assert.match(service, /startDate: \{ not: null \}/);
assert.match(service, /500/);
assert.match(service, /7 \* 60 \* 60/);
assert(page.includes('L\u1ecbch kh\u1edfi h\u00e0nh'), 'page title must be plain Vietnamese');
for (const label of ['Tu\u1ea7n n\u00e0y', 'Th\u00e1ng n\u00e0y', '30 ng\u00e0y t\u1edbi', 'Kh\u00f4ng c\u00f3 \u0111o\u00e0n kh\u1edfi h\u00e0nh trong kho\u1ea3ng n\u00e0y.']) {
  assert(client.includes(label), 'client missing label: ' + label);
}
for (const file of [page, client]) {
  assert(!file.includes(String.raw`\u`), 'no \\u escapes in app files');
  assert(!/[A-Za-z\u00c0-\u1ef9]\?[ A-Za-z\u00c0-\u1ef9]/.test(file.replace(/\?\.|\? |\?[a-zA-Z]+=/g, '')), 'no corrupted Vietnamese');
}
assert(service.indexOf('async departures(') > service.indexOf('async list('));
for (const file of ['apps/web/app/departure-schedule/DepartureScheduleClient.tsx', 'apps/web/app/departure-schedule/page.tsx', 'scripts/test-departure-schedule-contract.js']) {
  for (const line of read(file).split(/\r?\n/)) assert(line.length <= 200, file + ' has a long line');
}
assert.match(read('apps/web/app/AppShell.tsx'), /departure-schedule/);
console.log('departure schedule contract: ok');
