// Contract for vehicle management (TourKit "Quản lý xe"): fleet, pending car requests, dispatch calendar, vehicle report.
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

const schema = read('prisma/schema.prisma');
expect(/model Vehicle \{[\s\S]*?plateNumber\s+String\s+@unique/.test(schema), 'plates are unique in the fleet');
expect(/model VehicleSchedule \{[\s\S]*?status\s+VehicleScheduleStatus @default\(PENDING\)/.test(schema), 'car requests start as pending');
const migration = read('prisma/migrations/20261210110000_vehicle_fleet_schedule/migration.sql');
for (const permission of ['vehicle.view', 'vehicle.request', 'vehicle.manage', 'vehicle.approve']) {
  expect(migration.includes(`'${permission}'`), `migration grants ${permission}`);
  expect(read('apps/web/app/i18n.ts').includes(`'${permission}'`), `${permission} has a Vietnamese label`);
  expect(read('apps/web/app/security/SecurityClient.tsx').includes(`'${permission}'`), `role editor lists ${permission}`);
}
expect(read('apps/api/src/app.module.ts').includes('VehiclesModule'), 'API loads the vehicles module');

const controller = read('apps/api/src/modules/vehicles/vehicles.controller.ts');
const routeNeeds = (route, permission) => {
  const at = controller.indexOf(route);
  return at >= 0 && controller.slice(at, at + 120).includes(`@RequirePermissions('${permission}')`);
};
expect(controller.includes("@RequirePermissions('vehicle.view')\n@Controller('vehicles')"), 'reading needs vehicle.view');
expect(routeNeeds("@Post('schedules/:id/approve')", 'vehicle.approve'), 'approve needs vehicle.approve');
expect(routeNeeds("@Post('schedules/:id/reject')", 'vehicle.approve'), 'reject needs vehicle.approve');
expect(routeNeeds("@Post('schedules')", 'vehicle.request'), 'requests need vehicle.request');
expect(routeNeeds("@Post()", 'vehicle.manage'), 'adding a vehicle needs vehicle.manage');

const service = read('apps/api/src/modules/vehicles/vehicles.service.ts');
expect(service.includes('await this.assertVehicleFree(tx, { id, vehicleId: vehicle.id'), 'approval checks clashes and seats inside the transaction');
expect(service.includes('FROM "Vehicle" WHERE id = ${candidate.vehicleId} FOR UPDATE'), 'the vehicle row is locked so two approvals cannot both pass');
expect(service.includes("updateMany({ where: { id, status: 'PENDING' }, data: { status: 'APPROVED' } })"), 'approval re-checks that the request is still pending');
expect(service.includes("kind: 'vehicle.request'") && service.includes("kind: 'vehicle.approved'"), 'approvers and requesters are notified');
expect(service.includes('branchDepartmentScopeWhere<Prisma.OrderWhereInput>'), 'linking an order respects data scope');

const rules = load('apps/api/src/modules/vehicles/vehicle-rules.ts');
const trip = (id, vehicleId, startAt, endAt, status = 'APPROVED') => ({ id, vehicleId, startAt, endAt, status });
const candidate = trip('new', 'v1', '2026-12-12T01:00:00Z', '2026-12-12T05:00:00Z');
expect(rules.findVehicleClashes(candidate, [trip('a', 'v1', '2026-12-12T04:00:00Z', '2026-12-12T08:00:00Z')]).length === 1, 'overlapping approved trip clashes');
expect(rules.findVehicleClashes(candidate, [trip('a', 'v1', '2026-12-12T05:00:00Z', '2026-12-12T08:00:00Z')]).length === 0, 'back-to-back trips do not clash');
expect(rules.findVehicleClashes(candidate, [trip('a', 'v1', '2026-12-12T02:00:00Z', '2026-12-12T03:00:00Z', 'PENDING')]).length === 0, 'pending requests do not block a car');
expect(rules.findVehicleClashes(candidate, [trip('a', 'v2', '2026-12-12T02:00:00Z', '2026-12-12T03:00:00Z')]).length === 0, 'other vehicles do not clash');
const now = new Date('2026-12-08T00:00:00Z');
expect(rules.expiryState('2026-12-01', now) === 'expired' && rules.expiryState('2026-12-20', now) === 'soon' && rules.expiryState('2027-06-01', now) === 'ok', 'expiry states');
const report = rules.vehicleUsageReport(
  [{ id: 'v1', plateNumber: '51B', seats: 16, ownership: 'OWNED' }],
  [
    { vehicleId: 'v1', startAt: '2026-12-12T01:00:00Z', endAt: '2026-12-13T10:00:00Z', revenue: 5, cost: 3, passengers: 14 },
    { vehicleId: 'v1', startAt: '2026-12-13T11:00:00Z', endAt: '2026-12-13T12:00:00Z', revenue: 1, cost: 0, passengers: 2 },
  ],
  new Date('2026-11-30T17:00:00Z'),
  new Date('2026-12-31T17:00:00Z'),
);
expect(report.rows[0].trips === 2 && report.rows[0].daysUsed === 2 && report.rows[0].profit === 3 && report.periodDays === 31, 'report counts trips, distinct days and profit');

const view = load('apps/web/app/vehicles/vehicle-view.ts');
const busy = view.busyVehicleIds({ id: 'r', startAt: '2026-12-12T01:00:00Z', endAt: '2026-12-12T05:00:00Z' }, [
  trip('a', 'v1', '2026-12-12T04:00:00Z', '2026-12-12T08:00:00Z'),
  trip('b', 'v2', '2026-12-12T04:00:00Z', '2026-12-12T08:00:00Z', 'PENDING'),
]);
expect(busy.has('v1') && !busy.has('v2'), 'approval picker marks busy vehicles');

const notifications = read('apps/api/src/modules/notifications/notifications.service.ts');
expect(notifications.includes("key: 'vehicle-requests'") && notifications.includes("key: 'vehicle-documents'"), 'bell shows pending car requests and expiring vehicle papers');
expect(read('apps/web/app/AppShell.tsx').includes("{ label: 'Kho xe và lịch điều xe', href: '/vehicles'"), 'menu links the vehicle page');

if (failures.length) {
  console.error('Vehicle management contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Vehicle management contract passed.');

// Linked order details are masked for viewers whose data scope does not cover the order.
{
  const fs = require('fs');
  const path = require('path');
  const service = fs.readFileSync(path.join(__dirname, '..', 'apps/api/src/modules/vehicles/vehicles.service.ts'), 'utf8');
  const controller = fs.readFileSync(path.join(__dirname, '..', 'apps/api/src/modules/vehicles/vehicles.controller.ts'), 'utf8');
  for (const [name, ok] of [
    ['hiddenOrderIds scopes orders by branch/department', /hiddenOrderIds[\s\S]*branchDepartmentScopeWhere<Prisma\.OrderWhereInput>\(\{ id: \{ in: ids \}/.test(service)],
    ['payload drops the order when hidden', /order: orderHidden \? null : row\.order/.test(service)],
    ['no schedule response skips the mask', !/return schedulePayload\(row\);/.test(service)],
    ['schedule list passes the viewer', /this\.service\.schedules\(query, request\.user\)/.test(controller)],
  ]) {
    if (!ok) throw new Error(`vehicle order masking: ${name}`);
  }
  console.log('vehicle order masking contract ok');
}
