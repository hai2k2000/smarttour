const fs = require('fs');
const ts = require('typescript');
const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const dir = 'apps/api/src/modules/commission-reports/';

const controller = read(dir + 'commission-rules.controller.ts');
const service = read(dir + 'commission-rules.service.ts');
const moduleSource = read(dir + 'commission-reports.module.ts');
const dto = read(dir + 'dto/commission-rule.dto.ts');

for (const value of ['@Get()', "@RequirePermissions('commission.view')", '@Post()', "@RequirePermissions('commission.manage')", "@Put(':id')", "@Patch(':id/active')"]) {
  assert(controller.includes(value), 'controller missing ' + value);
}
assert(!controller.includes('@Delete'), 'no delete route: rules may already be used by commission entries');
assert(moduleSource.includes('CommissionRulesController') && moduleSource.includes('CommissionRulesService'), 'module registers controller and service');
for (const value of ['@Min(0) @Max(100)', 'IsEnum(OrderType)', "'CHECK_IN'", "'PROFIT'"]) assert(dto.includes(value), 'dto missing ' + value);

assert(service.includes('if (dto.isActive === false) return;'), 'overlap check runs when isActive is omitted');
assert(service.includes('isActive: true, ratePercent:'), 'enabling a rule checks overlap as active');
assert(!service.includes('TODO_VI'), 'messages are translated');
for (const message of ['Không tìm thấy quy tắc hoa hồng', 'Khoảng doanh thu bị chồng', 'Doanh thu đến phải lớn hơn']) assert(service.includes(message), 'missing message ' + message);

const ranges = read(dir + 'commission-rule-ranges.ts');
const js = ts.transpileModule(ranges, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', js)(mod, mod.exports);
const { rangesOverlap, rulesConflict, pickCommissionRule } = mod.exports;
const fallback = { productType: 'FIT_TOUR', minRevenue: null, maxRevenue: null, name: 'fallback' };
const low = { productType: 'FIT_TOUR', minRevenue: 0, maxRevenue: 50, name: 'low' };
const high = { productType: 'FIT_TOUR', minRevenue: 51, maxRevenue: null, name: 'high' };
const general = { productType: null, minRevenue: null, maxRevenue: null, name: 'general' };
assert(!rulesConflict(low, fallback) && !rulesConflict(fallback, high), 'a fallback rule does not block ranged rules');
assert(rulesConflict(fallback, { ...fallback }), 'two fallback rules of one type conflict');
assert(rulesConflict(low, { minRevenue: 40, maxRevenue: 60 }), 'overlapping ranged rules conflict');
const rules = [fallback, low, high, general];
assert(pickCommissionRule(rules, 'FIT_TOUR', 30).name === 'low', 'ranged rule wins over an older fallback');
assert(pickCommissionRule(rules, 'FIT_TOUR', 80).name === 'high', 'open-ended range');
assert(pickCommissionRule([fallback, low], 'FIT_TOUR', 80).name === 'fallback', 'fallback when no range matches');
assert(pickCommissionRule([low, general], 'FIT_TOUR', 80).name === 'general', 'all-type rule when the type has no match');
assert(pickCommissionRule([fallback], 'GIT_COMBO', 10) === undefined, 'no rule for other types');
assert(read(dir + 'commission-rules.service.ts').includes('rulesConflict(dto, rule)'), 'service uses rulesConflict');
assert(read(dir + 'commission-reports.service.ts').includes('pickCommissionRule(rules, type, revenue)'), 'sync uses pickCommissionRule');
assert(rangesOverlap({ minRevenue: 0, maxRevenue: 100 }, { minRevenue: 100, maxRevenue: 200 }), 'touching ranges overlap (pickRule is inclusive)');
assert(!rangesOverlap({ minRevenue: 0, maxRevenue: 99 }, { minRevenue: 100, maxRevenue: 200 }), 'separate ranges');
assert(rangesOverlap({ minRevenue: 0 }, { minRevenue: 500 }), 'open ranges overlap');

const page = read('apps/web/app/commission-rules/page.tsx');
const client = read('apps/web/app/commission-rules/CommissionRulesClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');
assert(page.includes('<h1>Thiết lập % hoa hồng</h1>') && page.includes("'commission.view'") && page.includes("'commission.manage'"), 'page title and permissions');
for (const label of ['Thêm quy tắc', 'Mọi loại đơn', 'Doanh thu', 'Lợi nhuận', 'Ngày đi (check-in)', 'Chưa có quy tắc hoa hồng.']) assert(client.includes(label), 'client missing label: ' + label);
assert(client.includes('/api/commission-rules') && client.includes('/active`'), 'client endpoints');
assert(shell.includes("{ label: 'Thiết lập % hoa hồng', href: '/commission-rules'"), 'menu entry');
for (const [name, text] of [['page', page], ['client', client], ['service', service]]) {
  assert(!text.includes(String.raw`\u`), name + ' contains a unicode escape');
  assert(!/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=|\?\?/g, '')), name + ' contains corrupted Vietnamese');
}

console.log('commission rules contract: PASS');
