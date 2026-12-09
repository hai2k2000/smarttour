// Contract for the second TourKit gap round: bulk voucher approval, pipeline SOS, KPI weights, FIT bulk price, email templates.
const fs = require('fs');
const path = require('path');
const read = (file) => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const checks = [];
const check = (name, ok) => checks.push([name, Boolean(ok)]);

const finance = read('apps/web/app/finance/FinanceClient.tsx');
check('bulk approve calls the per-voucher approve route', /\/api\/finance\/\$\{kind\}\/\$\{row\.id\}\/approve/.test(finance));
check('bulk approve only offers vouchers the user may approve', (finance.match(/canRunAction\(row\.approvalStatus, 'approve'\) && mayApprove\(row\.approverId\)/g) || []).length === 2);
check('bulk approve asks before running and reports failures', /window\.confirm\(`Duyệt \$\{rows\.length\}/.test(finance) && /Chưa duyệt được/.test(finance));

const pipeline = read('apps/web/app/sales-pipeline/SalesPipelineClient.tsx');
check('SOS is a NEW opportunity older than the limit', /row\.stage !== 'NEW'\) return false/.test(pipeline) && /hours \* 60 \* 60 \* 1000/.test(pipeline));
check('SOS limit defaults to 2 hours', /SOS_DEFAULT_HOURS = 2/.test(pipeline));

const kpi = read('apps/api/src/modules/reports/kpi.service.ts');
check('KPI score uses the revenue weight', /revenueRate \* weight \+ orderRate \* \(100 - weight\)/.test(kpi));
check('KPI score falls back to the single target that is set', /if \(revenueRate === null\) return orderRate;/.test(kpi));
check('copying targets keeps the weight', /revenueWeight: target\.revenueWeight/.test(kpi));
check('weight is validated 0-100', /@Min\(0\)\s+@Max\(100\)\s+revenueWeight/.test(read('apps/api/src/modules/reports/dto/kpi.dto.ts')));
check('weight migration exists', /ADD COLUMN "revenueWeight" INTEGER NOT NULL DEFAULT 70/.test(read('prisma/migrations/20261210150000_kpi_revenue_weight/migration.sql')));

const orders = read('apps/api/src/modules/orders/orders.service.ts');
const controller = read('apps/api/src/modules/orders/orders.controller.ts');
check('bulk price is FIT only and scoped', /Chỉnh giá hàng loạt chỉ dùng cho tour FIT/.test(orders) && /bulkPublicPrice[\s\S]{0,900}branchDepartmentScopeWhere<Prisma\.OrderWhereInput>\(\{ type: 'FIT_TOUR'/.test(orders));
check('bulk price needs order.manage', /bulk-public-price'\)\s+@HttpCode\(200\)\s+@RequirePermissions\('order\.manage'\)/.test(controller));
check('bulk price supports a dry run and writes a log', /!dto\.dryRun && changed\.length/.test(orders) && /BULK_PUBLIC_PRICE/.test(orders));
check('bulk price never goes negative', /Mức giảm làm giá âm/.test(read('apps/api/src/modules/orders/order-bulk-departures.ts')));

const settings = read('apps/api/src/modules/settings/settings.controller.ts');
check('email templates: read with order.view, write with system.config.manage', /Get\('email-templates'\)\s+@RequirePermissions\('order\.view'\)/.test(settings) && (settings.match(/email-templates[^\n]*\n\s+@RequirePermissions\('system\.config\.manage'\)/g) || []).length === 3);
check('email template table migration exists', /CREATE TABLE "EmailTemplate"/.test(read('prisma/migrations/20261210160000_email_templates/migration.sql')));
check('order email dialog can fill from a template', /fillEmailTemplate\(picked\.subject, model\.order\)/.test(read('apps/web/app/orders/[type]/OrderEmailDialog.tsx')));

const failed = checks.filter(([, ok]) => !ok);
if (failed.length) { console.error('FAILED:\n' + failed.map(([name]) => ' - ' + name).join('\n')); process.exit(1); }
console.log(`tourkit gap round 2 contract ok (${checks.length} checks)`);
