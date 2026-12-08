// Contract for emailing order documents: SMTP config, recipient/attachment hygiene, routes and UI wiring.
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
const load = (file, requireMap = {}) => {
  const out = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, experimentalDecorators: true, esModuleInterop: true } }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(out, { module: mod, exports: mod.exports, process, require: (name) => requireMap[name] ?? {} });
  return mod.exports;
};

const nest = { Injectable: () => () => undefined, Logger: class {}, BadRequestException: class extends Error {}, BadGatewayException: class extends Error {}, NotFoundException: class extends Error {} };
const mail = load('apps/api/src/modules/mail/mail.service.ts', { '@nestjs/common': nest, nodemailer: { default: {} } });
expect(mail.mailConfigFromEnv({}) === null, 'mail must be off without SMTP_HOST / MAIL_FROM');
const cfg = mail.mailConfigFromEnv({ SMTP_HOST: 'smtp.x', SMTP_PORT: '465', MAIL_FROM: 'A <a@x>' });
expect(cfg && cfg.port === 465 && cfg.secure === true && cfg.user === null, 'port 465 must default to TLS');
expect(mail.mailConfigFromEnv({ SMTP_HOST: 'smtp.x', MAIL_FROM: 'a@x', SMTP_SECURE: 'false', SMTP_PORT: '465' }).secure === false, 'SMTP_SECURE must override');

const emails = load('apps/api/src/modules/orders/order-emails.ts', { '@nestjs/common': nest });
expect(emails.safeAttachmentName('FIT-HG/xác nhận đơn.doc', 'x') === 'FIT-HG-xac-nhan-don.doc', `attachment name must be ASCII: ${emails.safeAttachmentName('FIT-HG/xác nhận đơn.doc', 'x')}`);
expect(emails.safeAttachmentName('../../etc/passwd', 'x') === 'etc-passwd.doc', 'attachment name must drop path parts');
expect(emails.safeAttachmentName('', 'ORD 1-tour') === 'ORD-1-tour.doc', 'attachment name must fall back');
expect(JSON.stringify(emails.uniqueEmails([' a@x.vn ', 'A@x.vn', '', 'b@x.vn'])) === '["a@x.vn","b@x.vn"]', 'recipients must be trimmed and de-duplicated');
const body = emails.orderEmailBody('Chào <b>\ndòng 2', { name: 'Sale <A>', email: 's@x', phone: null }, { systemCode: 'ORD-1', name: 'Tour <x>' });
expect(!body.html.includes('<b>') && body.html.includes('&lt;b&gt;<br>dòng 2') && body.html.includes('Sale &lt;A&gt;'), 'email body must escape the message and signature');
expect(body.text.includes('Chào <b>'), 'plain text part must keep the message');

const service = read('apps/api/src/modules/orders/order-emails.ts');
expect(service.includes('branchDepartmentScopeWhere') && service.includes("status: 'FAILED'") && service.includes("action: 'EMAIL_SENT'"), 'send must be data-scoped, log failures and write an order log');
expect(service.includes('replyTo: user?.email'), 'customer replies must go to the sender');
const controller = read('apps/api/src/modules/orders/orders.controller.ts');
const postAt = controller.indexOf("@Post(':type/:id/emails')");
expect(postAt >= 0 && controller.slice(postAt, postAt + 120).includes("@RequirePermissions('order.view', 'order.export')"), 'send email must need order.view + order.export');
const dto = read('apps/api/src/modules/orders/dto/order.dto.ts');
expect(dto.includes('class SendOrderEmailDto') && dto.includes('ArrayMaxSize(ORDER_EMAIL_MAX_RECIPIENTS') && dto.includes("IsEmail({}, { each: true"), 'email DTO must validate recipients');
const main = read('apps/api/src/main.ts');
expect(main.includes("app.use('/api/orders/:type/:id/emails'") && main.includes("limit: '3mb'"), 'only the email route may take a large JSON body');
const filter = read('apps/api/src/http-error-response.filter.ts');
expect(filter.includes('isBodyParserError') && filter.includes('PAYLOAD_TOO_LARGE'), 'oversized bodies must return 413, not 500');
const schema = read('prisma/schema.prisma');
expect(schema.includes('model OutboundEmail {') && fs.existsSync(path.join(root, 'prisma/migrations/20261208200000_outbound_emails/migration.sql')), 'OutboundEmail model and migration must exist');
for (const file of ['.env.example', '.env.production.example']) expect(read(file).includes('SMTP_HOST=') && read(file).includes('MAIL_FROM='), `${file} must document SMTP settings`);

const dialog = read('apps/web/app/orders/[type]/OrderEmailDialog.tsx');
expect(dialog.includes('createPortal') && dialog.includes('documentHtml: orderTourDocumentHtml(model, kind, options)'), 'dialog must render the saved document outside the order form');
expect(read('apps/web/app/orders/[type]/OrderTourDocumentActions.tsx').includes('<OrderEmailDialog'), 'document actions must offer email');
expect(read('apps/web/app/orders/[type]/OrderHoldGroupsPanel.tsx').includes('kind="hold-confirmation"'), 'hold group rows must email their confirmation');

if (failures.length) {
  console.error('Order emails contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order emails contract passed.');
