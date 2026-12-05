const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');
const assert = (condition, message) => { if (!condition) throw new Error(message); };

const stages = read('apps/api/src/modules/customers/opportunity-stages.ts');
const query = read('apps/api/src/modules/customers/dto/customer-query.dto.ts');
const body = read('apps/api/src/modules/customers/dto/customer-body.dto.ts');
const service = read('apps/api/src/modules/customers/customers.service.ts');
const controller = read('apps/api/src/modules/customers/customers.controller.ts');

for (const stage of ['NEW', 'CONTACTED', 'QUOTED', 'NEGOTIATING', 'WON', 'LOST']) assert(stages.includes(`'${stage}'`), 'missing stage ' + stage);
for (const token of ['IsIn(OPPORTUNITY_STAGES)', 'IsUUID()', 'closeFrom', 'closeTo', '@Type(() => Number)', '@MaxLength(180) owner', '@MaxLength(100) source']) {
  assert(query.includes(token), 'missing query token ' + token);
}
assert(body.includes('class OpportunityStageDto') && body.includes('IsIn(OPPORTUNITY_STAGES)'), 'stage dto');

const pipeline = service.slice(service.indexOf('async pipeline('), service.indexOf('async updateOpportunityStage('));
assert(pipeline.includes('branchDepartmentScopeWhere('), 'pipeline keeps data scope');
assert(pipeline.includes("query.source ? { source: query.source }") && pipeline.includes("query.campaignId ? { campaignId: query.campaignId }"), 'source and campaign filters combine in one customer filter');
assert(pipeline.includes('expectedCloseAt:') && pipeline.includes('86400000'), 'close date range, inclusive end');
assert(pipeline.includes('where: baseWhere'), 'stage cards ignore the stage filter');
assert(service.includes('lockWritableCustomerForWrite(tx, existing.customerId, user)'), 'stage change locks the customer in scope');
assert(service.includes("dto.stage === 'WON' ? 100 : dto.stage === 'LOST' ? 0"), 'won/lost probability');
assert(service.includes("'Không tìm thấy cơ hội bán'") && service.includes('Đổi giai đoạn: '), 'Vietnamese messages with accents');

const routes = [...controller.matchAll(/@(Get|Post|Put|Patch|Delete)\('([^']*)'\)/g)].map((match) => match[2]);
const firstId = routes.findIndex((route) => route.startsWith(':id'));
assert(routes.indexOf('opportunities') !== -1 && routes.indexOf('opportunities') < firstId, 'pipeline route before :id');
assert(routes.indexOf('opportunities/:opportunityId/stage') !== -1 && routes.indexOf('opportunities/:opportunityId/stage') < firstId, 'stage route before :id');

const page = read('apps/web/app/sales-pipeline/page.tsx');
const client = read('apps/web/app/sales-pipeline/SalesPipelineClient.tsx');
const shell = read('apps/web/app/AppShell.tsx');
assert(page.includes('<h1>Sale Pipeline</h1>') && page.includes("'customer.view'") && page.includes("'customer.manage'"), 'page title and permissions');
for (const label of ['Tạo mới', 'Đã liên hệ', 'Đã báo giá', 'Đang đàm phán', 'Chốt đơn', 'Hủy', 'Người phụ trách', 'Nguồn khách', 'Chiến dịch', 'Không có cơ hội bán phù hợp.']) {
  assert(client.includes(label), 'client missing label: ' + label);
}
assert(client.includes('/api/customers/opportunities?') && client.includes('/stage`'), 'client endpoints');
assert(shell.includes("{ label: 'Sale Pipeline', href: '/sales-pipeline'"), 'menu entry');
for (const [name, text] of [['page', page], ['client', client], ['stages', stages]]) {
  assert(!text.includes(String.raw`\u`), name + ' contains a unicode escape');
  assert(!/[A-Za-zÀ-ỹ]\?[A-Za-zÀ-ỹ]/.test(text.replace(/\?\.|\? |\?[a-zA-Z]+=/g, '')), name + ' contains corrupted Vietnamese');
}

console.log('sales pipeline contract: PASS');
