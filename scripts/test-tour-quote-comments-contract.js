// Contract for tour quote comments with @mentions (TourKit: bình luận báo giá, tag người nhận thông báo).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

expect(/model TourQuoteComment \{[\s\S]*?onDelete: Cascade[\s\S]*?mentionUserIds String\[\]/.test(read('prisma/schema.prisma')), 'comments belong to a quote and store mentions');
expect(fs.existsSync(path.join(root, 'prisma/migrations/20261209210000_tour_quote_comments/migration.sql')), 'migration must exist');

const controller = read('apps/api/src/modules/quotes/quotes.controller.ts');
for (const route of ["@Get('tours/:id/comments')", "@Post('tours/:id/comments')", "@Delete('tours/:id/comments/:commentId')"]) {
  const at = controller.indexOf(route);
  expect(at >= 0 && controller.slice(at, at + 120).includes("@RequirePermissions('quote.view')"), `${route} must need quote.view`);
}

const service = read('apps/api/src/modules/quotes/quote-comments.service.ts');
expect((service.match(/await this\.quotes\.getTourQuote\(quoteId, user\)/g) || []).length === 3, 'every comment route must check the quote is in the user data scope');
expect(service.includes("where: { id: { in: requested }, status: 'ACTIVE' }"), 'only active staff can be mentioned');
expect(service.includes("return comment.createdById === user.id || permissions.has('*') || permissions.has('quote.manage');"), 'only the author or a quote manager can delete');
expect(service.includes('await this.mail.send({ to: [address], subject, text, html });'), 'mention emails go one per person');
expect(service.includes('escapeHtml(info.content)'), 'comment text must be escaped in email');

const web = read('apps/web/app/quotes/tours/QuoteToursClient.tsx');
expect(web.includes('<QuoteComments quoteId={editingId} apiBase={browserApiBase()} />'), 'saved quotes must show the comment thread');

if (failures.length) {
  console.error('Tour quote comments contract failed:\n- ' + failures.join('\n- '));
  process.exit(1);
}
console.log('Tour quote comments contract passed.');
