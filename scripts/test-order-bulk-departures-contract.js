// Contract + date math for FIT bulk departures (tạo tour hàng loạt).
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
class BadRequestException extends Error {}
const out = ts.transpileModule(read('apps/api/src/modules/orders/order-bulk-departures.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const mod = { exports: {} };
vm.runInNewContext(out, { module: mod, exports: mod.exports, Date, Number, String, Set, require: () => ({ BadRequestException }) });
const { bulkDepartureDates, shiftedDepartureDates, departureCode } = mod.exports;
const throws = (fn) => { try { fn(); return false; } catch (error) { return error instanceof BadRequestException; } };

const saturdays = bulkDepartureDates('2027-04-01', '2027-04-30', [6]);
expect(saturdays.map((d) => d.toISOString().slice(0, 10)).join(',') === '2027-04-03,2027-04-10,2027-04-17,2027-04-24', 'saturdays of April 2027 wrong');
expect(throws(() => bulkDepartureDates('2027-04-01', '2027-04-30', [])), 'no weekday must fail');
expect(throws(() => bulkDepartureDates('2027-04-30', '2027-04-01', [6])), 'reversed range must fail');
expect(throws(() => bulkDepartureDates('2027-01-01', '2027-12-31', [0, 1, 2, 3, 4, 5, 6])), 'more than 60 departures must fail');
expect(throws(() => bulkDepartureDates('2027-04-05', '2027-04-09', [6])), 'range with no matching day must fail');
const template = { startDate: new Date('2027-04-03T00:00:00Z'), endDate: new Date('2027-04-04T00:00:00Z'), receiveDeadline: new Date('2027-03-27T10:00:00Z'), closeDeadline: null };
const shifted = shiftedDepartureDates(template, new Date('2027-04-10T00:00:00Z'));
expect(shifted.endDate === '2027-04-11T00:00:00.000Z' && shifted.receiveDeadline === '2027-04-03T10:00:00.000Z' && shifted.closeDeadline === undefined, `shifted dates wrong: ${JSON.stringify(shifted)}`);
expect(throws(() => shiftedDepartureDates({ ...template, startDate: null }, new Date())), 'template without start date must fail');
expect(departureCode('HL01', new Date('2027-04-10T00:00:00Z')) === 'HL01-100427', 'code must append ddmmyy');
expect(departureCode('HL01-030427', new Date('2027-04-10T00:00:00Z')) === 'HL01-100427', 'code from a copied departure must not stack dates');

const service = read('apps/api/src/modules/orders/orders.service.ts');
const controller = read('apps/api/src/modules/orders/orders.controller.ts');
const at = controller.indexOf("@Post(':type/:id/bulk-departures')");
expect(at >= 0 && controller.slice(at, at + 120).includes("@RequirePermissions('order.manage')"), 'bulk departures must need order.manage');
expect(service.includes("Tạo tour hàng loạt chỉ dùng cho tour FIT") && service.includes('members: [],') && service.includes('guides: [],'), 'bulk copies must be FIT only and drop members and guides');
expect(service.includes('taken.has(systemCode) || date.getTime() === template.startDate?.getTime()'), 'existing codes and the template date must be skipped');
expect(read('apps/web/app/orders/[type]/OrdersClient.tsx').includes('<OrderBulkDepartures'), 'FIT order form must offer bulk creation');

if (failures.length) {
  console.error('Order bulk departures contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Order bulk departures contract passed.');
