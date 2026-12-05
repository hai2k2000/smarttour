const fs=require('fs');const ok=(p,x)=>{const s=fs.readFileSync(p,'utf8');for(const v of x)if(!s.includes(v))throw Error(p+': '+v)};ok('prisma/schema.prisma',['enum FeedbackStatus','model OrderFeedback']);ok('prisma/migrations/20261205130000_order_feedback/migration.sql',['CREATE TABLE "OrderFeedback"']);ok('apps/api/src/modules/customer-feedback/customer-feedback.controller.ts',["@RequirePermissions('customer.view')","@RequirePermissions('customer.manage')"]);ok('apps/api/src/modules/customer-feedback/dto/customer-feedback.dto.ts',['@IsInt()','@Min(1)','@Max(5)','@Type(() => Number)','@ArrayMaxSize(200)']);ok('apps/api/src/modules/customer-feedback/customer-feedback.service.ts',['branchDepartmentScopeWhere','OrderStatus.CANCELLED','aggregate','groupBy','order.findMany','orderBy: [{ endDate: \'desc\'']);ok('apps/web/app/customer-feedback/page.tsx',['Phản hồi khách hàng']);ok('apps/web/app/customer-feedback/CustomerFeedbackClient.tsx',['Theo tour','by-order','Nạp danh sách khách','order-center?search=','scoreMax','careOwner']);ok('apps/web/app/AppShell.tsx',["/customer-feedback"]);for(const p of ['apps/api/src/modules/customer-feedback/customer-feedback.service.ts','apps/web/app/customer-feedback/CustomerFeedbackClient.tsx'])if(fs.readFileSync(p,'utf8').split('\n').some(x=>x.length>200))throw Error(p+': line too long');console.log('customer feedback contract: PASS');
// One feedback per person per order.
{
  const ts = require('typescript');
  const src = fs.readFileSync('apps/api/src/modules/customer-feedback/feedback-person.ts', 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(mod, mod.exports);
  const same = mod.exports.sameFeedbackPerson;
  if (!same({ phone: '090 123-4567', memberName: 'A' }, { phone: '0901234567', memberName: 'B' })) throw Error('same phone must match');
  if (same({ phone: '0901234567', memberName: 'A' }, { phone: '0907654321', memberName: 'A' })) throw Error('different phones must not match');
  if (!same({ memberName: ' Nguyễn An ' }, { memberName: 'nguyễn an', phone: '0901' })) throw Error('same name without both phones must match');
  const service = fs.readFileSync('apps/api/src/modules/customer-feedback/customer-feedback.service.ts', 'utf8');
  const client = fs.readFileSync('apps/web/app/customer-feedback/CustomerFeedbackClient.tsx', 'utf8');
  if (!service.includes('ConflictException') || !service.includes('skipped:')) throw Error('duplicates must be rejected/skipped');
  if (!client.includes('result.skipped') || !client.includes('<StaffSelect')) throw Error('UI must show skipped count and staff picker');
  console.log('customer feedback duplicate contract: PASS');
}
