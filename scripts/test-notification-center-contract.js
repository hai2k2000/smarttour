// Contract for the notification centre (topbar bell): stored per-user notifications plus live to-do counts.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

expect(/model UserNotification \{[\s\S]*?@@index\(\[userId, readAt, createdAt\]\)/.test(read('prisma/schema.prisma')), 'notifications are stored per user');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261209230000_user_notifications/migration.sql')), 'migration must exist');
expect(read('apps/api/src/app.module.ts').includes('NotificationsModule'), 'API must load the notifications module');

const service = read('apps/api/src/modules/notifications/notifications.service.ts');
expect(service.includes("this.prisma.userNotification.findMany({ where: { userId: user.id }"), 'users only see their own notifications');
expect(service.includes("const where: Prisma.UserNotificationWhereInput = { userId: user.id, readAt: null"), 'mark read is limited to the user');
expect(service.includes("approverId: user.id, approvalStatus: pending"), 'voucher alerts count only vouchers waiting on this user');
expect((service.match(/branchDepartmentScopeWhere<Prisma\.OrderWhereInput>/g) || []).length >= 2, 'order alerts respect data scope');
expect(read('apps/api/src/modules/notifications/notification-alerts.ts').includes("{ deadline: order.ticketDeadline, done: order.ticketStatus === 'ISSUED' }"), 'group flight alerts follow the form rules');

const comments = read('apps/api/src/modules/quotes/quote-comments.service.ts');
expect(comments.includes("kind: 'QUOTE_MENTION'") && comments.includes('link: `/quotes/tours?open=${encodeURIComponent(quoteId)}`'), 'mentions create a notification linking to the quote');

const shell = read('apps/web/app/AppShell.tsx');
expect(!shell.includes('<span>3</span>'), 'the bell must not show a fixed number');
expect(shell.includes('<NotificationPanel data={notifications}'), 'drawer must list notifications and to-dos');
expect(read('apps/web/app/quotes/tours/QuoteToursClient.tsx').includes("new URLSearchParams(window.location.search).get('open')"), 'quotes page must open ?open=<id>');
expect(read('apps/web/app/finance/FinanceClient.tsx').includes("approverId: searchParams.get('approverId') === 'me' ? 'me' : ''"), 'finance must honour approverId=me from the bell');

if (failures.length) {
  console.error('Notification centre contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Notification centre contract passed.');
