// Contract for the customer survey link (TourKit: tự động gửi link khảo sát sau tour).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const schema = read('prisma/schema.prisma');
expect(/surveyToken\s+String\?\s+@unique/.test(schema), 'orders keep a unique survey token');
expect(/autoSendSurveys\s+Boolean\s+@default\(false\)/.test(schema), 'automatic survey emails are off by default');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261210090000_order_survey_links/migration.sql')), 'migration must exist');

const service = read('apps/api/src/modules/customer-feedback/order-survey.service.ts');
expect(service.includes('if (!company?.autoSendSurveys) return 0;'), 'sweep only runs when the company turned it on');
expect(service.includes('endDate: { lt: today, gte: new Date(today.getTime() - SURVEY_AUTO_SEND_LOOKBACK_DAYS * DAY) }'), 'sweep only mails tours that ended in the last 7 days');
expect(service.includes("const claim = await this.prisma.order.updateMany({ where: { id: order.id, surveySentAt: null }"), 'each order is claimed before emailing so it is mailed once');
expect(service.includes("if (dto.website) return { ok: true };"), 'public form has a honeypot');
expect(service.includes("channel: 'ONLINE_SURVEY'"), 'answers are stored as order feedback');
expect(!/customerName|customerEmail|customerPhone/.test(service.slice(service.indexOf('async publicInfo'), service.indexOf('async submit'))), 'public info must not expose customer data');

const pub = read('apps/api/src/modules/customer-feedback/public-survey.controller.ts');
expect(pub.includes('@Public()') && pub.includes("@Controller('public/surveys')"), 'survey page API is public');
const admin = read('apps/api/src/modules/customer-feedback/order-survey.controller.ts');
expect((admin.match(/@RequirePermissions\('order.manage'\)/g) || []).length === 2, 'creating and emailing links needs order.manage');

expect(read('apps/web/proxy.ts').includes("'/khao-sat'"), 'survey page must be reachable without login');
expect(read('apps/web/app/AppShell.tsx').includes("shellPath?.startsWith('/khao-sat')"), 'survey page renders without the admin shell');
expect(fs.existsSync(path.join(root, 'apps/web/app/khao-sat/[token]/SurveyClient.tsx')), 'public survey page must exist');
expect(read('apps/web/app/orders/[type]/OrdersClient.tsx').includes('<OrderSurveyLink orderId={editingId}'), 'order survey step shows the link tools');
expect(read('apps/web/app/settings/company/CompanySettingsClient.tsx').includes('Tự động gửi link khảo sát khi tour kết thúc'), 'company settings offer the switch');

if (failures.length) {
  console.error('Order survey link contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order survey link contract passed.');
