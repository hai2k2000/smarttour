// Contract for the guide report, the customer refund list and the finance catalog (TourKit Báo cáo HDV, Danh sách hoàn tiền, Cấu hình danh mục).
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};
const load = (file) => {
  const source = ts.transpileModule(read(file), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const module = { exports: {} };
  new Function('module', 'exports', 'require', source)(module, module.exports, require);
  return module.exports;
};

// Guide report
const guides = read('apps/api/src/modules/tour-guides/tour-guides.controller.ts');
expect(guides.indexOf("@Get('report')") >= 0 && guides.indexOf("@Get('report')") < guides.indexOf("@Get(':id')"), 'report route is declared before :id');
const guideService = read('apps/api/src/modules/tour-guides/tour-guides.service.ts');
expect(guideService.includes('where: this.guideScopeWhere({ deletedAt: null, status: \'ACTIVE\' }, user)'), 'report follows the guide data scope');
const report = load('apps/api/src/modules/tour-guides/guide-report.ts');
const from = new Date('2026-11-30T17:00:00Z');
const to = new Date('2026-12-31T17:00:00Z');
const result = report.guideActivityReport(
  [{ id: 'g1', guideCode: 'H1', fullName: 'A', phone: null, languages: [] }, { id: 'g2', guideCode: 'H2', fullName: 'B', phone: null, languages: [] }],
  [
    { guideId: 'g1', startDate: '2026-12-10T01:00:00Z', endDate: '2026-12-12T10:00:00Z', status: 'CONFIRMED', orderId: 'o1', pax: 20 },
    { guideId: 'g1', startDate: '2026-12-08T03:00:00Z', endDate: '2026-12-08T03:00:00Z', status: 'BUSY', orderId: 'o2', pax: 5 },
    { guideId: 'g1', startDate: '2026-12-20T01:00:00Z', endDate: '2026-12-21T01:00:00Z', status: 'CANCELLED', orderId: 'o3', pax: 9 },
    { guideId: 'g2', startDate: '2026-12-15T01:00:00Z', endDate: '2026-12-16T01:00:00Z', status: 'AVAILABLE', orderId: null, pax: 0 },
  ],
  [{ orderId: 'o1', score: 5 }, { orderId: 'o1', score: 4 }, { orderId: 'o3', score: 1 }],
  from,
  to,
);
const g1 = result.rows.find((row) => row.guideId === 'g1');
expect(g1 && g1.tours === 2 && g1.daysGuided === 4 && g1.guests === 25, 'counts tours, days (same-instant schedule = 1 day) and guests, skipping cancelled');
expect(g1 && g1.averageScore === 4.5 && g1.feedbackCount === 2, 'score uses feedback of the guide\'s own orders only');
expect(result.rows.find((row) => row.guideId === 'g2').daysGuided === 0, 'available slots are not work');
expect(read('apps/web/app/AppShell.tsx').includes("href: '/tour-guides/report'"), 'menu links the guide report');

// Refund list
const finance = read('apps/web/app/finance/FinanceClient.tsx');
expect(finance.includes("voucherType=CUSTOMER_REFUND") && finance.includes("refunds: 'Hoàn tiền khách'"), 'finance has a refund tab filtered to customer refunds');
expect(read('apps/web/app/AppShell.tsx').includes("href: '/finance?tab=refunds'"), 'menu links the refund list');

// Finance catalog
const catalog = load('apps/api/src/modules/settings/finance-catalog.ts');
const merged = catalog.mergeFinanceCatalog([{ kind: 'PAYMENT_METHOD', code: 'QR', label: 'VietQR', active: true }, { kind: 'PAYMENT_METHOD', code: 'OFFSET', label: null, active: false }]);
expect(merged.find((row) => row.code === 'QR' && row.kind === 'PAYMENT_METHOD').label === 'VietQR', 'company names replace defaults');
expect(merged.find((row) => row.code === 'OFFSET').active === false && merged.find((row) => row.code === 'CASH').active === true, 'missing rows default to active');
expect(catalog.financeCatalogError([{ kind: 'PAYMENT_TYPE', code: 'CUSTOMER_REFUND', active: false }]) !== null, 'system-used codes cannot be switched off');
expect(catalog.financeCatalogError([{ kind: 'PAYMENT_METHOD', code: 'MOMO', active: true }]) !== null, 'unknown codes are refused');
expect(catalog.financeCatalogError([{ kind: 'RECEIPT_TYPE', code: 'COLLECT_ON_BEHALF', active: false }]) === null, 'other codes can be switched off');
const financeService = read('apps/api/src/modules/finance/finance.service.ts');
expect(financeService.includes("await this.assertCatalogActive([['RECEIPT_TYPE', dto.receiptType], ['PAYMENT_METHOD', dto.paymentMethod]]);"), 'new receipts refuse switched-off types');
expect(financeService.includes("await this.assertCatalogActive([['PAYMENT_TYPE', dto.voucherType], ['PAYMENT_METHOD', dto.paymentMethod]]);"), 'new payments refuse switched-off types');
const settings = read('apps/api/src/modules/settings/settings.controller.ts');
expect(settings.includes("@Put('finance-catalog')\n  @RequirePermissions('system.config.manage')"), 'only system config can edit the catalog');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261210130000_finance_catalog/migration.sql')), 'catalog migration exists');
expect(read('apps/web/app/settings/company/page.tsx').includes('<FinanceCatalogSettings />'), 'settings page shows the catalog');

if (failures.length) {
  console.error('Guide report / refunds / finance catalog contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Guide report / refunds / finance catalog contract passed.');
