const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const schema = read('prisma/schema.prisma');
const migration = read('prisma/migrations/20261206100000_sales_targets/migration.sql');
const controller = read('apps/api/src/modules/reports/kpi.controller.ts');
const dto = read('apps/api/src/modules/reports/dto/kpi.dto.ts');
const service = read('apps/api/src/modules/reports/kpi.service.ts');
const reports = read('apps/api/src/modules/reports/reports.service.ts');
const reportsModule = read('apps/api/src/modules/reports/reports.module.ts');

assert(schema.includes('model SalesTarget {') && schema.includes('@@unique([period, scope, targetName])'), 'SalesTarget model with unique key');
assert(migration.includes('CREATE TABLE "SalesTarget"') && migration.includes('"SalesTarget_period_scope_targetName_key"'), 'migration creates table and unique index');
assert(migration.includes("('super_admin', 'kpi.manage')") && migration.includes('ON CONFLICT ("roleId", permission) DO NOTHING'), 'migration grants kpi.manage idempotently');

const routes = [...controller.matchAll(/@(Get|Put|Delete|Post)\('([^']*)'\)\s*\n\s*@RequirePermissions\('([^']*)'\)/g)].map((match) => `${match[1]} ${match[2]} ${match[3]}`);
for (const route of ['Get progress report.view', 'Put targets kpi.manage', 'Delete targets/:id kpi.manage', 'Post targets/copy kpi.manage']) {
  assert(routes.includes(route), 'missing route ' + route);
}
assert(dto.includes('@Matches(KPI_PERIOD)') && dto.includes('@IsIn(KPI_SCOPES)'), 'period and scope validation');
assert(reportsModule.includes('KpiController') && reportsModule.includes('KpiService'), 'module registration');

assert(reports.includes("orderGroupedRowsFromDb({ dateField: 'createdAt', createdFrom: from, createdTo: to }"), 'actuals use order created date, same grouping as the employee report');
assert(service.includes('this.reports.actualsByScope(query.scope, from, to, user)'), 'actuals keep the caller data scope');
assert(service.includes("const note = dto.note?.trim() || null;"), 'empty note clears the old note');
assert(service.includes('KPI_MESSAGES.emptyName') && service.includes("'Không tìm thấy chỉ tiêu KPI'"), 'Vietnamese messages');
assert(!service.includes('TODO_VI'), 'messages translated');
assert(service.includes('skipDuplicates: true') && !service.includes('for (const target of targets)'), 'copy is one createMany that keeps existing targets');

const page = read('apps/web/app/kpi/page.tsx');
const client = read('apps/web/app/kpi/KpiClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');
const security = read('apps/web/app/security/SecurityClient.tsx');
const i18n = read('apps/web/app/i18n.ts');
assert(page.includes('<h1>Thiết lập KPI</h1>') && page.includes("'report.view'") && page.includes("'kpi.manage'"), 'page title and permissions');
for (const label of ['Chỉ tiêu doanh thu', 'Doanh thu thực tế', 'Chép chỉ tiêu tháng trước', 'Thêm chỉ tiêu', 'Nhân viên', 'Chi nhánh', 'Chưa đặt']) {
  assert(client.includes(label), 'client missing label: ' + label);
}
assert(client.includes('/api/kpi/progress?') && client.includes('/api/kpi/targets/copy') && client.includes("method: 'DELETE'"), 'client endpoints');
assert(shell.includes("{ label: 'Thiết lập KPI', href: '/kpi'"), 'menu entry');
assert(security.includes("'kpi.manage',") && i18n.includes("'kpi.manage': 'Quản lý chỉ tiêu KPI'"), 'permission listed in role editor with a label');
for (const [name, text] of [['page', page], ['client', client], ['service', service]]) {
  assert(!text.includes(String.raw`\u`), name + ' contains a unicode escape');
  assert(!/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=|\?\?/g, '')), name + ' contains corrupted Vietnamese');
}

console.log('kpi contract: PASS');
{
  const kpi = require('fs').readFileSync('apps/api/src/modules/reports/kpi.service.ts', 'utf8');
  if (!kpi.includes('this.rate(totals.targetedRevenue, totals.revenueTarget)') || !kpi.includes('this.rate(totals.targetedOrderCount, totals.orderTarget)')) throw Error('total rates must use targeted rows only');
  console.log('kpi targeted totals contract: PASS');
}
