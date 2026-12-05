const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const dto = read('apps/api/src/modules/customers/dto/customer-query.dto.ts');
const service = read('apps/api/src/modules/customers/customers.service.ts');
const controller = read('apps/api/src/modules/customers/customers.controller.ts');

assert(dto.includes("@IsIn(['true', 'false'])") && dto.includes('unassigned?: string'), 'unassigned filter dto');
assert(dto.includes('class LeadConversionQueryDto'), 'conversion query dto');
assert(service.includes("{ owner: null }, { owner: '' }") && service.includes('where.AND = [...(Array.isArray(where.AND) ? where.AND : []), { OR:'), 'unassigned uses AND, not where.OR');
assert(service.includes("!(field === 'owner' && query.unassigned === 'true')"), 'owner text filter is skipped when unassigned');

const conversion = service.slice(service.indexOf('async leadConversion('), service.indexOf('async updateOpportunityStage('));
assert(conversion.includes('branchDepartmentScopeWhere'), 'conversion keeps data scope');
assert((conversion.match(/by: \['owner', 'campaignId'\]/g) || []).length === 2, 'two groupBy calls');
assert(conversion.includes('orders: { some: { deletedAt: null } }'), 'converted means has a live order');
assert(conversion.includes("row.owner || ''"), 'null and empty owner merge into one row');
assert(service.includes("title: 'Cập nhật hàng loạt'"), 'bulk update title has Vietnamese accents');

const routes = [...controller.matchAll(/@(Get|Post|Put|Patch|Delete)\('([^']*)'\)/g)].map((match) => match[2]);
assert(routes.indexOf('leads/conversion') !== -1 && routes.indexOf('leads/conversion') < routes.findIndex((route) => route.startsWith(':id')), 'conversion route before :id');

const page = read('apps/web/app/lead-assignment/page.tsx');
const client = read('apps/web/app/lead-assignment/LeadAssignmentClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');
assert(page.includes('<h1>Chia số Sale</h1>') && page.includes("'customer.view'") && page.includes("'customer.manage'"), 'page title and permissions');
for (const label of ['Chưa phân công', 'Chia cho', 'Tỷ lệ chốt', 'Không có khách hàng phù hợp.']) assert(client.includes(label), 'client missing label: ' + label);
assert(client.includes('/api/customers/bulk-update') && client.includes('/api/customers/leads/conversion?') && client.includes("unassigned: 'true'"), 'client endpoints');
assert(shell.includes("{ label: 'Chia số Sale', href: '/lead-assignment'"), 'menu entry');
for (const [name, text] of [['page', page], ['client', client]]) {
  assert(!text.includes(String.raw`\u`), name + ' contains a unicode escape');
  assert(!/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=/g, '')), name + ' contains corrupted Vietnamese');
}

// splitEvenly: same algorithm as the client, checked on a few cases.
const source = client.slice(client.indexOf('export function splitEvenly'), client.indexOf('type Props'));
const ts = require('typescript');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const mod = { exports: {} };
new Function('module', 'exports', js)(mod, mod.exports);
const sizes = (count, owners) => mod.exports.splitEvenly([...Array(count).keys()], owners).map((part) => part.items.length).join(',');
assert(sizes(7, ['a', 'b', 'c']) === '3,2,2', 'split 7 over 3');
assert(sizes(2, ['a', 'b', 'c']) === '1,1,0', 'split 2 over 3');
assert(sizes(6, ['a', 'b']) === '3,3', 'split 6 over 2');

console.log('lead assignment contract: PASS');
