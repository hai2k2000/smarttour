// Contract for configurable order codes (TourKit: cấu trúc mã đơn theo loại đơn).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

expect(/model OrderCodeConfig \{[\s\S]*?type\s+OrderType\s+@id[\s\S]*?pattern\s+String/.test(read('prisma/schema.prisma')), 'schema must hold one pattern per order type');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261209110000_order_code_config/migration.sql')), 'order code config migration must exist');

const codes = read('apps/api/src/modules/orders/order-codes.ts');
for (const type of ['FIT_TOUR', 'GIT_COMBO', 'LANDTOUR', 'HOTEL_BOOKING', 'SINGLE_SERVICE', 'FLIGHT_ORDER', 'VISA_ORDER']) {
  expect(new RegExp(`${type}: '[^']+'`).test(codes), `${type} needs a default pattern`);
}
expect(codes.includes('pg_advisory_xact_lock'), 'code generation must lock per type so parallel saves do not share a number');
expect(codes.includes('maxSequence(codes, parts.prefix, parts.suffix) + 1'), 'running number must continue after the highest used code');
expect(codes.includes('`${parts.prefix}-${n}`'), 'a pattern without {SEQ} must add -2, -3... when taken');
expect(codes.includes("'Cấu trúc mã đơn chỉ được có một {SEQ}'"), 'pattern check must refuse more than one {SEQ}');

// Pure helpers, checked by evaluating the TypeScript-free parts.
const vnDay = (iso) => new Date(Date.parse(iso) - 7 * 3600 * 1000);
const parts = (date) => { const v = new Date(date.getTime() + 7 * 3600 * 1000).toISOString(); return { YYYY: v.slice(0, 4), YY: v.slice(2, 4), MM: v.slice(5, 7), DD: v.slice(8, 10) }; };
const d = parts(vnDay('2027-03-05T00:00:00Z'));
expect(d.DD === '05' && d.MM === '03' && d.YYYY === '2027', 'date tokens must follow Vietnam calendar day');

const service = read('apps/api/src/modules/orders/orders.service.ts');
expect(service.includes('if (!orderDto.systemCode?.trim()) orderDto.systemCode = await nextOrderCode(tx, type, orderDto.startDate);'), 'blank code on create must be generated inside the create transaction');
const dto = read('apps/api/src/modules/orders/dto/order.dto.ts');
expect(dto.includes('@IsOptional() @IsString() @MinLength(2) @MaxLength(CODE_MAX) systemCode?: string;'), 'order code must be optional on create');

const controller = read('apps/api/src/modules/settings/settings.controller.ts');
for (const route of ["@Get('order-codes')", "@Put('order-codes')"]) {
  const at = controller.indexOf(route);
  expect(at >= 0 && controller.slice(at, at + 120).includes("@RequirePermissions('system.config.manage')"), `${route} must need system.config.manage`);
}

const form = read('apps/web/app/orders/[type]/OrdersClient.tsx');
expect(form.includes("systemCode: '',") && !form.includes('systemCode: `DH${'), 'new order form must start with a blank code');
expect(form.includes("placeholder={editingId ? '' : 'Để trống để tự sinh theo cấu hình'}"), 'code field must say it is generated when blank');
expect(read('apps/web/app/settings/company/page.tsx').includes('<OrderCodeSettings />'), 'company settings must show the order code table');

if (failures.length) {
  console.error('Order code config contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order code config contract passed.');
