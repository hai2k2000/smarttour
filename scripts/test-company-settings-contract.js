const assert = require('assert');
const fs = require('fs');
const read = (file) => fs.readFileSync(file, 'utf8');

// Schema: single-row company profile, additive migration.
const schema = read('prisma/schema.prisma');
const model = schema.slice(schema.indexOf('model CompanySetting {'), schema.indexOf('}', schema.indexOf('model CompanySetting {')));
assert(model.includes('@id @default("default")'), 'CompanySetting must be a single default row');
for (const field of ['name', 'taxCode', 'bankAccount', 'logoUrl', 'updatedBy']) assert(new RegExp('\\b' + field + '\\s+String\\?').test(model), 'missing ' + field);
const migration = read('prisma/migrations/20261206150000_company_setting/migration.sql');
assert(migration.includes('CREATE TABLE "CompanySetting"') && !/\b(DROP|DELETE|UPDATE|ALTER)\b/.test(migration), 'migration must only create the table');

// Admin endpoints need the config permission; public endpoint is reviewed and narrow.
const controller = read('apps/api/src/modules/settings/settings.controller.ts');
assert.strictEqual((controller.match(/@RequirePermissions\('system\.config\.manage'\)/g) || []).length, 2, 'GET and PUT need system.config.manage');
const publicController = read('apps/api/src/modules/settings/public-company.controller.ts');
assert(publicController.includes('@Public()') && publicController.includes("@Controller('public/company')"));
const service = read('apps/api/src/modules/settings/settings.service.ts');
const publicFields = service.match(/PUBLIC_COMPANY_FIELDS = \[([^\]]*)\]/)[1];
for (const field of ['taxCode', 'bankAccount', 'representative', 'updatedBy', 'licenseNumber']) assert(!publicFields.includes(field), 'public company must not expose ' + field);
assert(read('scripts/audit-route-permissions.js').includes('public-company.controller.ts:get'));
const dto = read('apps/api/src/modules/settings/dto/company-setting.dto.ts');
assert(dto.includes('@IsEmail()') && dto.includes('@MaxLength(500) logoUrl'));
assert(read('apps/api/src/app.module.ts').includes('SettingsModule]'));

// Web: page gated, menu entry, permission catalog, public page reads settings.
assert(read('apps/web/app/settings/company/page.tsx').includes("'system.config.manage'"));
assert(read('apps/web/app/AppShell.tsx').includes("href: '/settings/company'"));
assert(read('apps/web/app/security/SecurityClient.tsx').includes("'system.config.manage'"));
assert(read('apps/web/app/i18n.ts').includes("'system.config.manage':"));
assert(read('apps/web/app/lich-khoi-hanh/PublicDeparturesClient.tsx').includes("fetch('/api/public/company'"));

console.log('company settings contract: PASS');
