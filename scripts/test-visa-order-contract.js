const fs=require('fs');
const schema=fs.readFileSync('prisma/schema.prisma','utf8');
const migration=fs.readFileSync('prisma/migrations/20261205090000_visa_order_type/migration.sql','utf8');
const orders=fs.readFileSync('apps/api/src/modules/orders/orders.service.ts','utf8');
const lifecycle=fs.readFileSync('apps/api/src/modules/orders/order-lifecycle.ts','utf8');
const quote=fs.readFileSync('apps/api/src/modules/quotations/quotations.service.ts','utf8');
const config=fs.readFileSync('apps/web/app/orders/order-config.ts','utf8');
const shell=fs.readFileSync('apps/web/app/AppShell.tsx','utf8');
const dto=fs.readFileSync('apps/api/src/modules/orders/dto/order.dto.ts','utf8');
const values=['NEW','RECEIVED','PROCESSING','SUBMITTED','SUPPLEMENT_REQUIRED','AWAITING_RESULT','APPROVED','REJECTED','WITHDRAWN','CANCELLED'];
function assert(x,m){if(!x)throw Error(m)}
assert(schema.includes('VISA_ORDER'),'OrderType missing VISA_ORDER'); assert(schema.includes('enum VisaStatus'),'VisaStatus missing'); values.forEach(v=>assert(schema.includes(`  ${v}`),`VisaStatus missing ${v}`));
assert(!/[\n\r](DROP|DELETE|UPDATE)\b/i.test(migration),'migration contains destructive SQL'); assert(fs.existsSync('prisma/migrations/20261205090000_visa_order_type/migration.sql'),'migration missing');
assert(orders.includes("visas: 'VISA_ORDER'"),'route mapping missing'); assert(lifecycle.includes('VISA_ORDER: STANDARD_ORDER_STATUS_TRANSITIONS'),'lifecycle missing'); assert(quote.includes("VISA: 'VISA_ORDER'"),'quotation mapping missing'); assert(config.includes("'visas'"),'web route missing'); assert(shell.includes("orderMenuItem('visas')"),'menu missing'); assert(dto.includes('@IsEnum(VisaStatus)'),'DTO validator missing');
console.log('TEST_VISA_ORDER_CONTRACT_OK');

const read = (path) => fs.readFileSync(path, 'utf8');
const changedFiles = [
  'apps/web/app/i18n.ts',
  'apps/web/app/orders/[type]/OrdersClient.tsx',
  'apps/web/app/orders/order-config.ts',
  'apps/web/app/suppliers/[type]/GenericSupplierClient.tsx',
];
const brokenLiteral = /\?ang gi\? ch\?|\?\? \?i v\?|\?\? ho\?n v\?|M\? h\? th\?ng|T\?n \?\?n|Kh\?ch h\?ng|M\? PNR|Th\? tr\?ng|Ng\?y kh\?i h\?nh/g;
for (const file of changedFiles) { for (const match of read(file).matchAll(brokenLiteral)) throw new Error('broken Vietnamese literal in ' + file + ': ' + match[0]); }
