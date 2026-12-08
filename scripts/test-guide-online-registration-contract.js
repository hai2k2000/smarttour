// Contract for guide online sign-up (TourKit: link đăng ký HDV online, chờ duyệt) and card/passport expiry alerts.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const schema = read('prisma/schema.prisma');
expect(/guideRegistrationToken\s+String\?\s+@unique/.test(schema), 'company settings must hold the sign-up link token');
const migration = path.join(root, 'prisma/migrations/20261209090000_guide_online_registration/migration.sql');
expect(fs.existsSync(migration), 'guide online registration migration must exist');

const service = read('apps/api/src/modules/tour-guides/guide-registration.service.ts');
expect(service.includes("status: 'PENDING'") && service.includes('source: GUIDE_REGISTRATION_SOURCE'), 'online sign-ups must start PENDING and be marked ONLINE');
expect(service.includes('timingSafeEqual') && service.includes('TOKEN_PATTERN'), 'token check must be constant-time and shape-checked');
expect(service.includes('GUIDE_REGISTRATION_PER_IP') && service.includes('TOO_MANY_REQUESTS'), 'public sign-up must be rate limited per IP');
expect(service.includes('if (dto.website) return { ok: true };'), 'honeypot field must silently drop bots');
expect(service.includes('if (existing) return { ok: true };'), 'duplicate phone/email must answer the same as success (no lookup through the form)');
expect(service.includes("Cần nhập lý do từ chối") && service.includes("Hồ sơ này không ở trạng thái chờ duyệt"), 'reject needs a reason; only pending profiles can be decided');
expect(service.includes('hasUnrestrictedDataScope'), 'link and approvals are for company-wide staff only');

const dto = read('apps/api/src/modules/tour-guides/dto/guide-registration.dto.ts');
expect(!/bankAccount|taxCode|avatarUrl|fileUrl/.test(dto), 'public form must not take bank, tax or file fields');

const publicController = read('apps/api/src/modules/tour-guides/public-guide-registration.controller.ts');
expect(publicController.includes('@Public()') && publicController.includes("@Controller('public/guide-registration')"), 'public sign-up controller must be under /public');
const controller = read('apps/api/src/modules/tour-guides/tour-guides.controller.ts');
const linkAt = controller.indexOf("@Get('registration-link')");
expect(linkAt >= 0 && linkAt < controller.indexOf("@Get(':id')"), 'registration-link route must come before :id');
for (const route of ["@Get('registration-link')", "@Post('registration-link')", "@Delete('registration-link')", "@Post(':id/approval')"]) {
  const at = controller.indexOf(route);
  expect(at >= 0 && controller.slice(at, at + 120).includes("@RequirePermissions('guide.manage')"), `${route} must need guide.manage`);
}

const settings = read('apps/api/src/modules/settings/settings.service.ts');
expect((settings.match(/guideRegistrationToken: _token/g) || []).length >= 2, 'company settings read/update must not return the sign-up token');
const guideOptions = read('apps/api/src/modules/orders/order-guide-schedule-sync.ts');
expect(guideOptions.includes("status: 'ACTIVE'"), 'order guide picker must list only approved (ACTIVE) guides');

const guides = read('apps/api/src/modules/tour-guides/tour-guides.service.ts');
expect(guides.includes('export function guideDocumentAlerts(') && guides.includes('documentAlerts: guideDocumentAlerts(cards, documents)'), 'guide list must carry card/passport expiry alerts');

expect(read('apps/web/proxy.ts').includes("'/dang-ky-hdv'"), 'sign-up page must be reachable without login');
expect(read('apps/web/app/AppShell.tsx').includes("startsWith('/dang-ky-hdv')"), 'sign-up page must render without the internal shell');
const client = read('apps/web/app/tour-guides/TourGuidesClient.tsx');
expect(client.includes('<GuideRegistrationLinkButton') && client.includes('<GuideApprovalButtons'), 'guide list must offer the link dialog and approve/reject');
expect(client.includes("{ value: 'PENDING', label: 'Chờ duyệt' }"), 'guide list must filter pending profiles');

if (failures.length) {
  console.error('Guide online registration contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Guide online registration contract passed.');
