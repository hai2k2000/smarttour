// Contract for default terms per order type (TourKit: điều khoản mặc định theo loại đơn trong cài đặt chung).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

expect(/model OrderTermTemplate \{[\s\S]*?@@id\(\[type, language\]\)/.test(read('prisma/schema.prisma')), 'schema must hold one template per order type and language');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261209130000_order_term_templates/migration.sql')), 'order term templates migration must exist');

const controller = read('apps/api/src/modules/settings/settings.controller.ts');
const need = (route, permission) => {
  const at = controller.indexOf(route);
  expect(at >= 0 && controller.slice(at, at + 160).includes(`@RequirePermissions('${permission}')`), `${route} must need ${permission}`);
};
need("@Get('order-terms')", 'system.config.manage');
need("@Put('order-terms')", 'system.config.manage');
need("@Get('order-terms/:type')", 'order.view');

const service = read('apps/api/src/modules/settings/settings.service.ts');
expect(service.includes('if (!terms && !notes) await tx.orderTermTemplate.deleteMany'), 'clearing both fields must remove the template');

const form = read('apps/web/app/orders/[type]/OrdersClient.tsx');
expect(form.includes('setFormOpen(true); void prefillDefaultTerms(); }'), 'new order must load the default terms');
expect(form.includes("if (current.some((row) => hasAnyText(row, ['terms', 'notes']))) return;"), 'prefill must not overwrite terms the user already typed');
expect(read('apps/web/app/settings/company/page.tsx').includes('<OrderTermSettings />'), 'company settings must show the default terms editor');

if (failures.length) {
  console.error('Order term templates contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order term templates contract passed.');
