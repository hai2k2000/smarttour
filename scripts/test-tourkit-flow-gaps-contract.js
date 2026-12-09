const fs = require('fs');

function read(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

function includes(source, text, message) {
  if (!source.includes(text)) throw new Error(message);
}

const schema = read('prisma/schema.prisma');
const dto = read('apps/api/src/modules/orders/dto/order.dto.ts');
const sync = read('apps/api/src/modules/orders/order-children-sync.ts');
const service = read('apps/api/src/modules/orders/orders.service.ts');
const mapper = read('apps/api/src/modules/orders/order-data-mapper.ts');
const web = read('apps/web/app/orders/[type]/OrdersClient.tsx');

// Guide advance and settlement per tour (TourKit: tạm ứng, thu hộ, chi hộ, trả tour).
for (const field of ['advanceAmount', 'collectedAmount', 'spentAmount', 'settlementStatus']) {
  includes(schema, `  ${field}`, `OrderGuide must store ${field}.`);
  includes(dto, `${field}?:`, `OrderGuideDto must accept ${field}.`);
  includes(sync, `${field}:`, `guideData must save ${field}.`);
  includes(web, `'${field}'`, `Order form guide rows must show ${field}.`);
}
includes(read('prisma/migrations/20261211090000_order_guide_settlement/migration.sql'), '"settlementStatus"', 'Guide settlement migration must add settlementStatus.');
includes(dto, "@IsIn(['', 'SETTLED'])", 'Guide settlement status must be limited to known values.');
includes(web, 'export function guideBalance', 'Order form must compute what each guide owes or is owed.');
includes(web, '<GuideSettlementSummary', 'Order form must show the guide settlement summary.');

// Profit split among staff (TourKit: Phân chia lợi nhuận).
includes(schema, 'model OrderProfitShare {', 'Prisma must define OrderProfitShare.');
includes(schema, 'profitShares      OrderProfitShare[]', 'Order must relate to profit shares.');
includes(read('prisma/migrations/20261211100000_order_profit_shares/migration.sql'), 'ON DELETE CASCADE', 'Profit shares must be removed with their order.');
includes(dto, 'class OrderProfitShareDto', 'Orders DTO must accept profit shares.');
includes(dto, '@Max(100) percent?: number;', 'A profit share percent must be at most 100.');
includes(sync, 'export function assertProfitShareTotal', 'API must reject profit splits above 100%.');
const assertCalls = sync.split('assertProfitShareTotal(dto.profitShares)').length - 1;
if (assertCalls !== 2) throw new Error('Profit split total must be checked on both create and update.');
includes(service, "profitShares: { orderBy: { sortOrder: 'asc' } }", 'Order detail and edit must load profit shares.');
includes(service, "'profitShares',", 'Order logs must omit raw profit share rows.');
includes(mapper, 'profitShares: order.profitShares?.map(', 'Copying an order must copy its profit split.');
includes(web, "name=\"profitShares\"", 'Order form must show profit share rows.');
includes(web, 'export function profitShareAmounts', 'Order form must compute each staff share from profit.');

// Foreign-currency receipts/payments and a discussion thread per voucher.
const financeService = read('apps/api/src/modules/finance/finance.service.ts');
const financeDto = read('apps/api/src/modules/finance/dto/finance-body.dto.ts');
const financeController = read('apps/api/src/modules/finance/finance.controller.ts');
const financeComments = read('apps/api/src/modules/finance/finance-voucher-comments.service.ts');
const financeWeb = read('apps/web/app/finance/FinanceClient.tsx');
const routeAudit = read('scripts/audit-route-permissions.js');
const currencyMigration = read('prisma/migrations/20261211110000_finance_currency_comments/migration.sql');
for (const table of ['FinanceReceipt', 'FinancePayment']) includes(currencyMigration, `ALTER TABLE "${table}" ADD COLUMN "currency"`, `${table} must store its currency.`);
includes(schema, 'model FinanceVoucherComment {', 'Prisma must define voucher comments.');
includes(financeService, "  'currency',\n  'exchangeRate',\n  'foreignAmount',", 'Finance writes must accept currency fields.');
includes(financeService, "...this.currencyData(dto, receiptAmount, 'Số tiền thu')", 'Receipts must validate foreign amount × rate.');
includes(financeService, "...this.currencyData(dto, amount, 'Số tiền chi')", 'Payments must validate foreign amount × rate.');
includes(financeService, 'Math.abs(expected - vndAmount) > 1', 'The VND amount must match the converted foreign amount.');
includes(financeDto, 'export class FinanceVoucherCommentDto', 'Voucher comments need a DTO.');
for (const route of ["@Get('receipts/:id/comments')", "@Post('receipts/:id/comments')", "@Delete('payments/:id/comments/:commentId')"]) includes(financeController, route, `Finance controller must expose ${route}.`);
includes(financeComments, 'branchDepartmentScopeWhere({ id, deletedAt: null }, user)', 'Voucher comments must follow the voucher data scope.');
includes(financeComments, "permissions.has(kind === 'RECEIPT' ? 'finance.receipt.approve' : 'finance.payment.approve')", 'Only the author or an approver may delete a voucher comment.');
includes(routeAudit, "finance.controller.ts:addReceiptComment", 'Route audit must list the reviewed voucher comment routes.');
includes(financeWeb, 'function ForeignAmountFields', 'Receipt/payment forms must offer currency and exchange rate.');
includes(financeWeb, 'function VoucherDiscussion', 'Finance lists must open the voucher discussion.');

// Customer identity papers, follower, member document expiry.
const customerService = read('apps/api/src/modules/customers/customers.service.ts');
const customerDto = read('apps/api/src/modules/customers/dto/customer-body.dto.ts');
const identityWeb = read('apps/web/app/customers/CustomerIdentityFields.tsx');
const customersWeb = read('apps/web/app/customers/CustomersClient.tsx');
const scan = read('apps/web/app/orders/[type]/member-id-scan.ts');
for (const field of ['identityNumber', 'identityIssuedDate', 'identityIssuedPlace', 'passportNumber', 'passportIssuedDate', 'passportExpiryDate', 'follower']) {
  includes(schema, `  ${field} `, `Customer must store ${field}.`);
  includes(customerDto, `${field}?: string;`, `Customer DTO must accept ${field}.`);
  includes(customerService, `set('${field}'`, `Customer service must save ${field}.`);
}
includes(customerService, 'Ngày hết hạn hộ chiếu phải sau ngày cấp', 'Passport expiry must not be before its issue date.');
includes(identityWeb, '<MemberIdScanner single', 'Customer papers must offer the CCCD/passport quick scan.');
includes(identityWeb, 'export function passportWarning', 'Customer form must warn about passports expiring within 6 months.');
includes(customersWeb, '<CustomerIdentityPanel', 'Customer detail must show and edit identity papers.');
includes(read('prisma/migrations/20261211120000_customer_identity_papers/migration.sql'), 'ALTER TABLE "OrderMember" ADD COLUMN "expiryDate"', 'Order members must store document expiry.');
includes(scan, 'expiryDate: mrzExpiryIso(line2.slice(21, 27))', 'Passport MRZ scan must fill the expiry date.');
includes(web, "['expiryDate','Hết hạn','date']", 'Order member rows must show document expiry.');
includes(web, 'export function expiringMembers', 'Order form must flag papers expiring before departure + 6 months.');

// Group email to every guest of an order.
const orderEmails = read('apps/api/src/modules/orders/order-emails.ts');
const ordersController = read('apps/api/src/modules/orders/orders.controller.ts');
includes(ordersController, "@Post(':type/:id/group-email')", 'Orders must expose the group email route.');
includes(dto, 'export class SendOrderGroupEmailDto', 'Group email needs a DTO.');
includes(orderEmails, 'export async function sendOrderGroupEmail', 'Group email must be implemented.');
includes(orderEmails, 'await mail.send({ to: [recipient.email]', 'Each guest must get a separate email so addresses stay private.');
includes(orderEmails, 'branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ id, type, deletedAt: null }, user)', 'Group email must respect the order data scope.');
includes(orderEmails, "documentKind: 'group-email'", 'Group emails must be logged in the email history.');
includes(web, '<OrderGroupEmail', 'Order members step must offer Gửi email đoàn.');

// Tour quote: program library, photo gallery, operation brief carried to the order.
const quoteController = read('apps/api/src/modules/quotes/quotes.controller.ts');
const quoteMedia = read('apps/api/src/modules/quotes/quote-media.service.ts');
const quoteOrder = read('apps/api/src/modules/quotes/tour-quote-order.ts');
const quoteWeb = read('apps/web/app/quotes/tours/QuoteToursClient.tsx');
includes(schema, 'model TourQuoteImage {', 'Prisma must define quote images.');
for (const field of ['guideRequirement', 'giftNote', 'handoverDocs', 'surveyQuestions']) includes(quoteWeb, `register('${field}')`, `Quote form must edit ${field}.`);
includes(quoteController, "@Get('tour-programs')", 'Quotes must expose the tour-program library.');
includes(quoteController, "@Post('tours/:id/images')", 'Quotes must accept gallery uploads.');
includes(quoteMedia, "startsWith('image/')", 'Quote gallery must only accept images.');
includes(quoteMedia, 'await this.quotes.getTourQuote(quoteId, user);', 'Quote gallery must follow the quote data scope.');
includes(quoteOrder, '...operationBrief(quote),', 'Converting a quote must carry its operation brief to the order.');
includes(quoteWeb, '<ProgramLibraryPicker', 'Quote form must offer Lấy lịch trình từ thư viện.');
includes(quoteWeb, '<QuoteGallery', 'Quote form must show the photo gallery.');

// Create an opportunity directly on the Sale Pipeline, with an attachment.
const customersController = read('apps/api/src/modules/customers/customers.controller.ts');
const pipelineWeb = read('apps/web/app/sales-pipeline/SalesPipelineClient.tsx');
const createOpportunity = read('apps/web/app/sales-pipeline/CreateOpportunity.tsx');
includes(read('prisma/migrations/20261211140000_opportunity_attachment/migration.sql'), '"attachmentUrl"', 'Opportunities must store an attachment.');
includes(customersController, "@Post('opportunities/:opportunityId/file')", 'Opportunity attachment upload route must exist.');
includes(customerService, 'await this.getWritableCustomer(opportunity.customerId, user);', 'Opportunity attachment must respect the customer write scope.');
includes(customerService, 'createdOpportunityId', 'Creating an opportunity must return its id for the attachment upload.');
includes(createOpportunity, '/api/customers/${customer.id}/opportunities', 'Pipeline must create the opportunity on the chosen CRM customer.');
includes(pipelineWeb, '<CreateOpportunity', 'Sale Pipeline must offer Tạo cơ hội.');

console.log('TourKit flow gaps contract passed.');
