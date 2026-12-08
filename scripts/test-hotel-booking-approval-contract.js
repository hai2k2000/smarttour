// Contract for hotel booking approval (TourKit: a booking counts in reports only once approved).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

const schema = read('prisma/schema.prisma');
const migration = path.join(root, 'prisma/migrations/20261208220000_hotel_booking_approval/migration.sql');
expect(schema.includes('enum HotelBookingStage {') && schema.includes('enum BookingApprovalStatus {') && schema.includes('bookingApprovalStatus BookingApprovalStatus?'), 'schema must hold hotel stage and booking approval');
expect(fs.existsSync(migration), 'hotel booking approval migration must exist');
const sql = fs.existsSync(migration) ? fs.readFileSync(migration, 'utf8') : '';
expect(sql.includes(`SET "bookingApprovalStatus" = 'APPROVED'`) && sql.includes(`WHERE "type" = 'HOTEL_BOOKING'`), 'existing hotel bookings must stay in reports (approved by migration)');
expect(sql.includes("'order.booking.approve'"), 'migration must grant order.booking.approve to super_admin');

const service = read('apps/api/src/modules/orders/orders.service.ts');
expect(service.includes("type === 'HOTEL_BOOKING' ? { bookingApprovalStatus: 'PENDING'"), 'new hotel bookings must start pending');
expect(service.includes('const reapprove =') && service.includes("bookingApprovalStatus: 'PENDING', bookingApprovedBy: null"), 'changing revenue/cost of an approved booking must send it back for approval');
expect(service.includes("Nhập lý do từ chối booking") && service.includes("Chỉ booking khách sạn mới cần duyệt"), 'reject needs a reason and only hotel bookings can be approved');
const controller = read('apps/api/src/modules/orders/orders.controller.ts');
const at = controller.indexOf("@Post(':type/:id/booking-approval')");
expect(at >= 0 && controller.slice(at, at + 160).includes("@RequirePermissions('order.booking.approve')"), 'booking approval must need order.booking.approve');
const reports = read('apps/api/src/modules/reports/reports.service.ts');
const orderWhere = reports.slice(reports.indexOf('private orderWhere('), reports.indexOf('private tourWhere('));
expect(orderWhere.includes('NOT: [UNAPPROVED_HOTEL_BOOKINGS]'), 'order reports must skip unapproved hotel bookings');
const relation = reports.slice(reports.indexOf('private orderRelationWhere('), reports.indexOf('private orderRelationWhere(') + 300);
expect(!relation.includes('UNAPPROVED_HOTEL_BOOKINGS'), 'debt ledgers rely on an empty relation filter; do not add the approval filter there');

expect(read('apps/web/app/orders/[type]/OrdersClient.tsx').includes('<HotelBookingApproval'), 'hotel booking form must show the approval bar');
expect(read('apps/web/app/security/SecurityClient.tsx').includes("'order.booking.approve'"), 'role editor must list order.booking.approve');
expect(read('apps/web/app/i18n.ts').includes("'order.booking.approve'"), 'permission must have a Vietnamese label');

if (failures.length) {
  console.error('Hotel booking approval contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Hotel booking approval contract passed.');
