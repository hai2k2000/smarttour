import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Order, OrderCostStatus, OrderPaymentStatus, OrderStatus, OrderType, PaymentStatus, Prisma, TourStatus, TourType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { branchDepartmentScopeWhere, RequestUser, userPermissions } from '../auth/data-scope';
import { containsSearch, normalizeListSearch } from '../list-search';
import { ReportQueryDto } from './dto/report-query.dto';
import { toReportCsv } from './report-csv';

type FinanceReportView = 'all' | 'overview' | 'orders' | 'receipts' | 'payments' | 'customer-debt' | 'supplier-debt' | 'reconciliation';
type ReportQuery = ReportQueryDto & { financeView?: string };
const FINANCE_REPORT_VIEWS = new Set<FinanceReportView>(['all', 'overview', 'orders', 'receipts', 'payments', 'customer-debt', 'supplier-debt', 'reconciliation']);
const FINANCE_ORDER_SELECT = {
  id: true,
  type: true,
  systemCode: true,
  tourCode: true,
  holdCode: true,
  name: true,
  customerName: true,
  customerPhone: true,
  status: true,
  paymentStatus: true,
  costStatus: true,
  startDate: true,
  endDate: true,
  branch: true,
  department: true,
  operatorOwner: true,
  createdBy: true,
  totalRevenue: true,
  paidAmount: true,
  totalCost: true,
  paidCost: true,
  profit: true,
  commission: true,
  note: true,
} satisfies Prisma.OrderSelect;
const FINANCE_RECEIPT_SELECT = {
  id: true,
  reversalOfId: true,
  receiptCode: true,
  receiptName: true,
  receiptType: true,
  payerName: true,
  payerPhone: true,
  paymentDate: true,
  paymentMethod: true,
  approvalStatus: true,
  totalAmount: true,
  receiptAmount: true,
  branch: true,
  assignedStaff: true,
  customer: { select: { fullName: true, phone: true } },
  orders: { select: { orderId: true, orderCode: true, tourCode: true, tourName: true, amount: true } },
} satisfies Prisma.FinanceReceiptSelect;
const FINANCE_PAYMENT_SELECT = {
  id: true,
  reversalOfId: true,
  voucherCode: true,
  voucherName: true,
  voucherType: true,
  paymentDate: true,
  paymentMethod: true,
  supplierId: true,
  orderId: true,
  receiverName: true,
  receiverPhone: true,
  approvalStatus: true,
  totalAmount: true,
  paymentAmount: true,
  branch: true,
  assignedStaff: true,
  supplier: { select: { supplierCode: true, name: true, phone: true } },
  order: { select: { systemCode: true, tourCode: true, name: true } },
  tour: { select: { tourCode: true, name: true } },
  operationVoucher: { select: { voucherCode: true } },
} satisfies Prisma.FinancePaymentSelect;
const FINANCE_CASHFLOW_SELECT = {
  id: true,
  entryType: true,
  amount: true,
  paymentDate: true,
  orderId: true,
} satisfies Prisma.FinanceCashflowEntrySelect;
type TourFinanceRow = Prisma.TourGetPayload<{
  include: {
    customers: true;
    revenues: true;
    costs: true;
    services: true;
    financeReceipts: true;
    financePayments: true;
  };
}>;
type FinanceOrderReportRow = Prisma.OrderGetPayload<{
  select: typeof FINANCE_ORDER_SELECT;
}>;
type FinanceReceiptReportRow = Prisma.FinanceReceiptGetPayload<{
  select: typeof FINANCE_RECEIPT_SELECT;
}>;
type FinancePaymentReportRow = Prisma.FinancePaymentGetPayload<{
  select: typeof FINANCE_PAYMENT_SELECT;
}>;
type FinanceCashflowReportRow = Prisma.FinanceCashflowEntryGetPayload<{
  select: typeof FINANCE_CASHFLOW_SELECT;
}>;
type MetricRow = {
  key: string;
  label: string;
  orderCount: number;
  customerCount: number;
  revenue: number;
  paidAmount: number;
  remainingRevenue: number;
  cost: number;
  paidCost: number;
  remainingCost: number;
  profit: number;
  commission: number;
  marginRate: number;
};
type ReportGroupKey =
  | 'by-created-date'
  | 'by-checkin-date'
  | 'by-checkout-date'
  | 'by-approved-date'
  | 'by-employee'
  | 'by-agency'
  | 'by-branch'
  | 'by-department'
  | 'by-market'
  | 'by-type';
type ExportReportKey = 'revenue' | 'profit' | 'finance' | 'customer-debt' | 'supplier-debt' | 'employees';

const REPORT_GROUPS = new Set<ReportGroupKey>([
  'by-created-date',
  'by-checkin-date',
  'by-checkout-date',
  'by-approved-date',
  'by-employee',
  'by-agency',
  'by-branch',
  'by-department',
  'by-market',
  'by-type',
]);
const EXPORT_REPORTS = new Set<ExportReportKey>(['revenue', 'profit', 'finance', 'customer-debt', 'supplier-debt', 'employees']);
const ORDER_TYPES = new Set<string>(Object.values(OrderType));
const TOUR_TYPES = new Set<string>(Object.values(TourType));
const ORDER_STATUSES = new Set<string>(Object.values(OrderStatus));
/** Hotel bookings count in reports only once approved (TourKit "duyệt booking"). */
const UNAPPROVED_HOTEL_BOOKINGS: Prisma.OrderWhereInput = { type: OrderType.HOTEL_BOOKING, bookingApprovalStatus: { in: ['PENDING', 'REJECTED'] } };
const TOUR_STATUSES = new Set<string>(Object.values(TourStatus));
const ORDER_PAYMENT_STATUSES = new Set<string>(Object.values(OrderPaymentStatus));
const TOUR_PAYMENT_STATUSES = new Set<string>(Object.values(PaymentStatus));
const ORDER_COST_STATUSES = new Set<string>(Object.values(OrderCostStatus));
const ORDER_DATE_FIELDS = ['createdAt', 'bookingDate', 'startDate', 'endDate', 'paymentDate', 'settledAt'] as const;
const TOUR_DATE_FIELDS = ['createdAt', 'bookingDate', 'startDate', 'endDate', 'closedAt'] as const;
const FINANCE_DATE_FIELDS = ['createdAt', 'bookingDate', 'startDate', 'endDate', 'paymentDate', 'settledAt', 'documentDate'] as const;
const FINANCE_REPORT_DETAIL_LIMIT = 200;
type OrderDateField = typeof ORDER_DATE_FIELDS[number];
type TourDateField = typeof TOUR_DATE_FIELDS[number];
type FinanceDateField = typeof FINANCE_DATE_FIELDS[number];


@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async overview(query: ReportQuery, user?: RequestUser) {
    const canViewDebtReports = this.canViewDebtReports(user);
    const [summary, counts, totalCustomers, supplierDebtCount, byType, byMonth] = await Promise.all([
      this.orderSummaryFromDb(query, user),
      this.orderOverviewCountsFromDb(query, user),
      this.orderCustomerCountFromDb(query, user),
      canViewDebtReports ? this.supplierDebtCountFromDb(query, user) : Promise.resolve(0),
      this.orderOverviewByTypeFromDb(query, user),
      this.orderOverviewByMonthFromDb(query, user),
    ]);
    return {
      ...summary,
      ...counts,
      totalCustomers,
      supplierDebtCount,
      byType,
      byMonth,
    };
  }

  async businessSummary(query: ReportQuery, user?: RequestUser) {
    const [orders, summary, revenueByType, revenueByBranch, profitByEmployee] = await Promise.all([
      this.orders(query, user),
      this.orderSummaryFromDb(query, user),
      this.orderGroupedRowsFromDb(query, 'by-type', user),
      this.orderGroupedRowsFromDb(query, 'by-branch', user),
      this.orderGroupedRowsFromDb(query, 'by-employee', user),
    ]);
    return {
      summary,
      revenueByType,
      revenueByBranch,
      profitByEmployee,
      recentOrders: orders.slice(0, 100),
    };
  }

  async revenue(groupBy: string, query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const group = this.normalizeGroup(groupBy);
    const scopedQuery = { ...query, dateField: this.dateFieldFromGroup(group, query.dateField) };
    const [rows, summary] = await Promise.all([
      this.orderGroupedRowsFromDb(scopedQuery, group, user),
      this.orderSummaryFromDb(scopedQuery, user),
    ]);
    return { summary, rows };
  }

  async profit(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const groupBy = this.normalizeGroup(query.groupBy || 'by-employee');
    const scopedQuery = { ...query, dateField: this.dateFieldFromGroup(groupBy, query.dateField) };
    const [rows, summary] = await Promise.all([
      this.orderGroupedRowsFromDb(scopedQuery, groupBy, user),
      this.orderSummaryFromDb(scopedQuery, user),
    ]);
    return { summary, rows: rows.map((row) => ({ ...row, profitAfterCommission: row.profit - row.commission })) };
  }

  async finance(query: ReportQuery, user?: RequestUser) {
    this.assertFinanceQuery(query);
    const view = this.financeView(query);
    if (view === 'overview') return this.financeOverview(query, user);
    if (view === 'orders') return this.financeOrderDetail(query, user);
    if (view === 'receipts') return this.financeReceipts(query, user);
    if (view === 'payments') return this.financePayments(query, user);
    if (view === 'customer-debt') return this.financeCustomerDebt(query, user);
    if (view === 'supplier-debt') return this.financeSupplierDebt(query, user);
    if (view === 'reconciliation') return this.financeReconciliation(query, user);
    return this.financeFull(query, user);
  }

  private financeView(query: ReportQuery): FinanceReportView {
    const view = query.financeView as FinanceReportView | undefined;
    return view && FINANCE_REPORT_VIEWS.has(view) ? view : 'all';
  }

  private async financeOverview(query: ReportQuery, user?: RequestUser) {
    return this.financeBase(query, user);
  }

  private async financeReceipts(query: ReportQuery, user?: RequestUser) {
    const [base, receiptRows] = await Promise.all([
      this.financeBase(query, user),
      this.financeReceiptRows(query, user),
    ]);
    return {
      ...base,
      receiptRows: receiptRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT).map((row) => this.receiptRows(row)),
      orphanReceiptRows: this.orphanReceiptRows(receiptRows).slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  private async financePayments(query: ReportQuery, user?: RequestUser) {
    const [base, paymentRows] = await Promise.all([
      this.financeBase(query, user),
      this.financePaymentRows(query, user),
    ]);
    return {
      ...base,
      paymentRows: paymentRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT).map((row) => this.paymentRows(row)),
      orphanPaymentRows: this.orphanPaymentRows(paymentRows).slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  private async financeCustomerDebt(query: ReportQuery, user?: RequestUser) {
    const [base, customerDebtReport] = await Promise.all([
      this.financeBase(query, user),
      this.customerDebtReport({ ...query, dateField: 'documentDate' }, user, FINANCE_REPORT_DETAIL_LIMIT),
    ]);
    return {
      ...base,
      customerDebtRows: customerDebtReport.rows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  private async financeSupplierDebt(query: ReportQuery, user?: RequestUser) {
    const [base, supplierDebtReport] = await Promise.all([
      this.financeBase(query, user),
      this.supplierDebtReport({ ...query, dateField: 'documentDate' }, user, FINANCE_REPORT_DETAIL_LIMIT),
    ]);
    return {
      ...base,
      supplierDebtRows: supplierDebtReport.rows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  private async financeOrderDetail(query: ReportQuery, user?: RequestUser) {
    const [base, orders, receiptRows, paymentRows, cashflowRows] = await Promise.all([
      this.financeBase(query, user),
      this.financeOrders(this.financeOrderQuery(query), user),
      this.financeReceiptRows(query, user),
      this.financePaymentRows(query, user),
      this.financeCashflowRows(query, user),
    ]);
    const orderRows = this.financeOrderRows(orders, receiptRows, paymentRows, cashflowRows);
    const grouped = this.groupFinanceOrderRows(orderRows, 'by-type');
    return {
      ...base,
      rows: grouped.rows,
      byType: grouped.rows,
      orderRows: orderRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  private async financeReconciliation(query: ReportQuery, user?: RequestUser) {
    const [base, orders, receiptRows, paymentRows, cashflowRows] = await Promise.all([
      this.financeBase(query, user),
      this.financeOrders(this.financeOrderQuery(query), user),
      this.financeReceiptRows(query, user),
      this.financePaymentRows(query, user),
      this.financeCashflowRows(query, user),
    ]);
    const orderRows = this.financeOrderRows(orders, receiptRows, paymentRows, cashflowRows);
    const orphanReceiptRows = this.orphanReceiptRows(receiptRows);
    const orphanPaymentRows = this.orphanPaymentRows(paymentRows);
    const reconciliationRows = this.financeReconciliationRows(orderRows, orphanReceiptRows, orphanPaymentRows);
    return {
      ...base,
      summary: { ...base.summary, issueCount: reconciliationRows.length },
      reconciliationRows: reconciliationRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      orphanReceiptRows: orphanReceiptRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      orphanPaymentRows: orphanPaymentRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  private async financeBase(query: ReportQuery, user?: RequestUser) {
    const orderQuery = this.financeOrderQuery(query);
    const canViewDebtReports = this.canViewDebtReports(user);
    const [orderSummary, orderCount, financeSummary, cashflowByMonth, customerDebtSummary, supplierDebtSummary] = await Promise.all([
      this.orderSummaryFromDb(orderQuery, user),
      this.orderCountFromDb(orderQuery, user),
      this.financeSummaryFromDb(query, user),
      this.financeCashflowByMonthFromDb(query, user),
      canViewDebtReports ? this.customerDebtSummaryReport({ ...query, dateField: 'documentDate' }, user) : Promise.resolve(null),
      canViewDebtReports ? this.supplierDebtSummaryReport({ ...query, dateField: 'documentDate' }, user) : Promise.resolve(null),
    ]);
    return {
      summary: this.financeReportSummary(orderSummary, orderCount, financeSummary, customerDebtSummary, supplierDebtSummary),
      cashflowByMonth,
    };
  }

  private canViewDebtReports(user?: RequestUser) {
    const permissions = userPermissions(user);
    return permissions.has('*') || permissions.has('finance.debt.view');
  }

  private financeReportSummary(orderSummary: any, orderCount: number, financeSummary: any, customerDebtSummary: any, supplierDebtSummary: any, issueCount?: number) {
    const summary: any = {
      ...orderSummary,
      paidAmount: financeSummary.netReceipt,
      remainingRevenue: Math.max(orderSummary.totalRevenue - financeSummary.netReceipt, 0),
      paidCost: financeSummary.netPayment,
      remainingCost: Math.max(orderSummary.totalCost - financeSummary.netPayment, 0),
      totalReceipt: financeSummary.totalReceipt,
      totalPayment: financeSummary.totalPayment,
      netCashflow: financeSummary.netCashflow,
      receiptCount: financeSummary.receiptCount,
      paymentCount: financeSummary.paymentCount,
      customerDebtBalance: Number(customerDebtSummary?.balance || customerDebtSummary?.remainingRevenue || 0),
      supplierDebtBalance: Number(supplierDebtSummary?.balance || supplierDebtSummary?.remainingAmount || 0),
      orderCount,
    };
    if (issueCount !== undefined) summary.issueCount = issueCount;
    return summary;
  }

  private async financeFull(query: ReportQuery, user?: RequestUser) {
    const [orders, orderSummary, orderCount, receiptRows, paymentRows, cashflowRows, financeSummary, cashflowByMonth, customerDebtReport, supplierDebtReport] = await Promise.all([
      this.financeOrders(this.financeOrderQuery(query), user),
      this.orderSummaryFromDb(this.financeOrderQuery(query), user),
      this.orderCountFromDb(this.financeOrderQuery(query), user),
      this.financeReceiptRows(query, user),
      this.financePaymentRows(query, user),
      this.financeCashflowRows(query, user),
      this.financeSummaryFromDb(query, user),
      this.financeCashflowByMonthFromDb(query, user),
      this.customerDebtReport({ ...query, dateField: 'documentDate' }, user, FINANCE_REPORT_DETAIL_LIMIT),
      this.supplierDebtReport({ ...query, dateField: 'documentDate' }, user, FINANCE_REPORT_DETAIL_LIMIT),
    ]);
    const orderRows = this.financeOrderRows(orders, receiptRows, paymentRows, cashflowRows);
    const orphanReceiptRows = this.orphanReceiptRows(receiptRows);
    const orphanPaymentRows = this.orphanPaymentRows(paymentRows);
    const reconciliationRows = this.financeReconciliationRows(orderRows, orphanReceiptRows, orphanPaymentRows);
    const grouped = this.groupFinanceOrderRows(orderRows, 'by-type');
    const summary = this.financeReportSummary(orderSummary, orderCount, financeSummary, customerDebtReport.summary, supplierDebtReport.summary, reconciliationRows.length);
    return {
      summary,
      rows: grouped.rows,
      byType: grouped.rows,
      cashflowByMonth,
      orderRows: orderRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      receiptRows: receiptRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT).map((row) => this.receiptRows(row)),
      paymentRows: paymentRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT).map((row) => this.paymentRows(row)),
      customerDebtRows: customerDebtReport.rows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      supplierDebtRows: supplierDebtReport.rows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      reconciliationRows: reconciliationRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      orphanReceiptRows: orphanReceiptRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
      orphanPaymentRows: orphanPaymentRows.slice(0, FINANCE_REPORT_DETAIL_LIMIT),
    };
  }

  async orderHistory(orderId: string, user?: RequestUser) {
    const order = await this.prisma.order.findFirst({
      where: branchDepartmentScopeWhere({ id: orderId, deletedAt: null }, user),
      include: { logs: { orderBy: { createdAt: 'desc' } }, salesItems: true, operationItems: { include: { supplier: true } } },
    });
    if (!order) throw new NotFoundException('Không tìm thấy đơn hàng');
    return order;
  }

  async customerDebt(query: ReportQuery, user?: RequestUser) {
    return this.customerDebtReport(query, user, 1000);
  }

  async supplierDebt(query: ReportQuery, user?: RequestUser) {
    return this.supplierDebtReport(query, user, 1000);
  }

  private async customerDebtReport(query: ReportQuery, user: RequestUser | undefined, take: number) {
    this.assertDebtQuery(query);
    const where = branchDepartmentScopeWhere(this.customerDebtWhere(query), user);
    const [rows, summary] = await Promise.all([
      this.customerDebtRowsFromDb(where, take),
      this.customerDebtSummaryFromDb(where),
    ]);
    return {
      summary,
      rows,
    };
  }

  private async supplierDebtReport(query: ReportQuery, user: RequestUser | undefined, take: number) {
    this.assertDebtQuery(query);
    const where = branchDepartmentScopeWhere(this.supplierDebtWhere(query), user);
    const [rows, summary] = await Promise.all([
      this.supplierDebtRowsFromDb(where, take),
      this.supplierDebtSummaryFromDb(where),
    ]);
    return {
      summary,
      rows,
    };
  }

  private async customerDebtSummaryReport(query: ReportQuery, user: RequestUser | undefined) {
    this.assertDebtQuery(query);
    const where = branchDepartmentScopeWhere(this.customerDebtWhere(query), user);
    return this.customerDebtSummaryFromDb(where);
  }

  private async supplierDebtSummaryReport(query: ReportQuery, user: RequestUser | undefined) {
    this.assertDebtQuery(query);
    const where = branchDepartmentScopeWhere(this.supplierDebtWhere(query), user);
    return this.supplierDebtSummaryFromDb(where);
  }

  async supplierHistory(supplierId: string, query: ReportQuery, user?: RequestUser) {
    this.assertSupplierHistoryQuery(query);
    return this.prisma.operationVoucher.findMany({
      where: this.operationVoucherScopeWhere({ deletedAt: null, supplierId, ...this.dateRange('serviceDate', query.dateFrom, query.dateTo) }, user),
      include: { payments: true },
      orderBy: [{ serviceDate: 'desc' }, { voucherCode: 'asc' }],
      take: 300,
    });
  }

  async employees(query: ReportQuery, user?: RequestUser) {
    return this.employeePerformance(query, user);
  }

  async employeePerformance(query: ReportQuery, user?: RequestUser) {
    const [rows, summary] = await Promise.all([
      this.orderGroupedRowsFromDb(query, 'by-employee', user),
      this.orderSummaryFromDb(query, user),
    ]);
    const employeeRows = rows.map((row) => ({
      ...row,
      averageOrderValue: row.orderCount ? row.revenue / row.orderCount : 0,
      profitAfterCommission: row.profit - row.commission,
      commission: row.commission,
      paidRatio: row.revenue ? (row.paidAmount / row.revenue) * 100 : 0,
    }));
    return { summary, rows: employeeRows };
  }

  async exportCsv(report: string, query: ReportQuery, user?: RequestUser) {
    const reportKey = this.normalizeExportReport(report);
    if (reportKey === 'customer-debt') return toReportCsv((await this.customerDebt(query, user)).rows);
    if (reportKey === 'supplier-debt') return toReportCsv((await this.supplierDebt(query, user)).rows);
    if (reportKey === 'finance') return toReportCsv((await this.financeFull(query, user)).rows || []);
    if (reportKey === 'employees') return toReportCsv((await this.employeePerformance(query, user)).rows);
    if (reportKey === 'profit') return toReportCsv((await this.profit(query, user)).rows);
    return toReportCsv((await this.revenue(query.groupBy || 'by-created-date', query, user)).rows);
  }

  private financeOrderSelect() {
    return FINANCE_ORDER_SELECT;
  }

  private financeReceiptSelect() {
    return FINANCE_RECEIPT_SELECT;
  }

  private financePaymentSelect() {
    return FINANCE_PAYMENT_SELECT;
  }

  private financeCashflowSelect() {
    return FINANCE_CASHFLOW_SELECT;
  }

  private async financeOrders(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    return this.prisma.order.findMany({
      where: branchDepartmentScopeWhere(this.orderWhere(query), user),
      select: this.financeOrderSelect(),
      orderBy: [{ createdAt: 'desc' }, { systemCode: 'asc' }],
      take: 1000,
    });
  }

  private async orders(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    return this.prisma.order.findMany({
      where: branchDepartmentScopeWhere(this.orderWhere(query), user),
      include: { _count: { select: { members: true, operationItems: true } } },
      orderBy: [{ createdAt: 'desc' }, { systemCode: 'asc' }],
      take: 1000,
    });
  }

  private async orderSummaryFromDb(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const total = await this.prisma.order.aggregate({
      where: branchDepartmentScopeWhere(this.orderWhere(query), user),
      _sum: {
        totalRevenue: true,
        paidAmount: true,
        remainingRevenue: true,
        totalCost: true,
        paidCost: true,
        remainingCost: true,
        profit: true,
        commission: true,
      },
    });
    const totalRevenue = Number(total._sum.totalRevenue ?? 0);
    const profit = Number(total._sum.profit ?? 0);
    return {
      totalRevenue,
      paidAmount: Number(total._sum.paidAmount ?? 0),
      remainingRevenue: Number(total._sum.remainingRevenue ?? 0),
      totalCost: Number(total._sum.totalCost ?? 0),
      paidCost: Number(total._sum.paidCost ?? 0),
      remainingCost: Number(total._sum.remainingCost ?? 0),
      profit,
      commission: Number(total._sum.commission ?? 0),
      commissionRevenue: totalRevenue,
      marginRate: totalRevenue ? (profit / totalRevenue) * 100 : 0,
    };
  }

  private async orderCountFromDb(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    return this.prisma.order.count({
      where: branchDepartmentScopeWhere(this.orderWhere(query), user),
    });
  }

  private async orderOverviewCountsFromDb(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const where = branchDepartmentScopeWhere(this.orderWhere(query), user);
    const [totalOrders, unpaidOrders, unpaidCostOrders, settledOrders] = await Promise.all([
      this.prisma.order.count({ where }),
      this.prisma.order.count({ where: { AND: [where, { remainingRevenue: { gt: 0 } }] } }),
      this.prisma.order.count({ where: { AND: [where, { remainingCost: { gt: 0 } }] } }),
      this.prisma.order.count({ where: { AND: [where, { settledAt: { not: null } }] } }),
    ]);
    return {
      totalOrders,
      unpaidOrders,
      unpaidCostOrders,
      settledOrders,
    };
  }

  private async orderCustomerCountFromDb(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const where = branchDepartmentScopeWhere(this.orderWhere(query), user);
    const noPhone: Prisma.OrderWhereInput = { OR: [{ customerPhone: null }, { customerPhone: '' }] };
    const noEmail: Prisma.OrderWhereInput = { OR: [{ customerEmail: null }, { customerEmail: '' }] };
    const noName: Prisma.OrderWhereInput = { OR: [{ customerName: null }, { customerName: '' }] };
    const [phoneRows, emailRows, nameRows, anonymousOrders] = await Promise.all([
      this.prisma.order.groupBy({ by: ['customerPhone'], where: { AND: [where, { customerPhone: { not: null } }] } }),
      this.prisma.order.groupBy({ by: ['customerEmail'], where: { AND: [where, noPhone, { customerEmail: { not: null } }] } }),
      this.prisma.order.groupBy({ by: ['customerName'], where: { AND: [where, noPhone, noEmail, { customerName: { not: null } }] } }),
      this.prisma.order.count({ where: { AND: [where, noPhone, noEmail, noName] } }),
    ]);
    return (
      phoneRows.filter((row) => this.nonEmpty(row.customerPhone)).length +
      emailRows.filter((row) => this.nonEmpty(row.customerEmail)).length +
      nameRows.filter((row) => this.nonEmpty(row.customerName)).length +
      anonymousOrders
    );
  }

  private async supplierDebtCountFromDb(query: ReportQuery, user?: RequestUser) {
    const where = branchDepartmentScopeWhere(this.supplierDebtWhere(query), user);
    const groups = await this.prisma.supplierLedgerEntry.groupBy({
      by: ['supplierId'],
      where,
      _sum: { debitAmount: true, creditAmount: true },
    });
    return groups.filter((row) => Number(row._sum.creditAmount ?? 0) - Number(row._sum.debitAmount ?? 0) !== 0).length;
  }

  private async orderOverviewByTypeFromDb(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const groups = await this.prisma.order.groupBy({
      by: ['type'],
      where: branchDepartmentScopeWhere(this.orderWhere(query), user),
      _count: { _all: true },
      _sum: this.orderMetricSums(),
    });
    return groups
      .map((row) => this.orderMetricRow(String(row.type || 'Khác'), String(row.type || 'Khác'), this.groupCount(row), row._sum || {}))
      .sort((left, right) => right.revenue - left.revenue);
  }

  private async orderOverviewByMonthFromDb(query: ReportQuery, user?: RequestUser) {
    this.assertOrderQuery(query);
    const groups = await this.prisma.order.groupBy({
      by: ['createdAt'],
      where: branchDepartmentScopeWhere(this.orderWhere(query), user),
      _count: { _all: true },
      _sum: this.orderMetricSums(),
    });
    const months = new Map<string, MetricRow>();
    for (const row of groups) {
      const key = row.createdAt ? row.createdAt.toISOString().slice(0, 7) : 'NO_DATE';
      const current = months.get(key) || this.emptyRow(key, key);
      const metric = this.orderMetricRow(key, key, this.groupCount(row), row._sum || {});
      current.orderCount += metric.orderCount;
      current.customerCount += metric.customerCount;
      current.revenue += metric.revenue;
      current.paidAmount += metric.paidAmount;
      current.remainingRevenue += metric.remainingRevenue;
      current.cost += metric.cost;
      current.paidCost += metric.paidCost;
      current.remainingCost += metric.remainingCost;
      current.profit += metric.profit;
      current.commission += metric.commission;
      current.marginRate = current.revenue ? (current.profit / current.revenue) * 100 : 0;
      months.set(key, current);
    }
    return [...months.values()].sort((left, right) => right.key.localeCompare(left.key));
  }

  private orderMetricSums(): Prisma.OrderSumAggregateInputType {
    return {
      totalRevenue: true,
      paidAmount: true,
      remainingRevenue: true,
      totalCost: true,
      paidCost: true,
      remainingCost: true,
      profit: true,
      commission: true,
    };
  }

  private groupCount(row: { _count?: true | { _all?: number | null } }) {
    return typeof row._count === 'object' ? Number(row._count._all || 0) : 0;
  }

  private orderMetricRow(key: string, label: string, orderCount: number, sums: {
    totalRevenue?: Prisma.Decimal | number | null;
    paidAmount?: Prisma.Decimal | number | null;
    remainingRevenue?: Prisma.Decimal | number | null;
    totalCost?: Prisma.Decimal | number | null;
    paidCost?: Prisma.Decimal | number | null;
    remainingCost?: Prisma.Decimal | number | null;
    profit?: Prisma.Decimal | number | null;
    commission?: Prisma.Decimal | number | null;
  }): MetricRow {
    const revenue = Number(sums.totalRevenue ?? 0);
    const profit = Number(sums.profit ?? 0);
    return {
      key,
      label,
      orderCount,
      customerCount: orderCount,
      revenue,
      paidAmount: Number(sums.paidAmount ?? 0),
      remainingRevenue: Number(sums.remainingRevenue ?? 0),
      cost: Number(sums.totalCost ?? 0),
      paidCost: Number(sums.paidCost ?? 0),
      remainingCost: Number(sums.remainingCost ?? 0),
      profit,
      commission: Number(sums.commission ?? 0),
      marginRate: revenue ? (profit / revenue) * 100 : 0,
    };
  }

  async actualsByScope(scope: 'EMPLOYEE' | 'BRANCH', from: string, to: string, user?: RequestUser) {
    const groupBy = scope === 'EMPLOYEE' ? 'by-employee' : 'by-branch';
    const rows = await this.orderGroupedRowsFromDb({ dateField: 'createdAt', createdFrom: from, createdTo: to }, groupBy, user);
    return rows.map((row) => ({ name: row.label, revenue: row.revenue, orderCount: row.orderCount, profit: row.profit }));
  }
  private async orderGroupedRowsFromDb(query: ReportQuery, groupBy: ReportGroupKey, user?: RequestUser) {
    this.assertOrderQuery(query);
    const where = branchDepartmentScopeWhere(this.orderWhere(query), user);
    if (groupBy === 'by-created-date') return this.orderDateGroupedRowsFromDb(where, 'createdAt');
    if (groupBy === 'by-checkin-date') return this.orderDateGroupedRowsFromDb(where, 'startDate');
    if (groupBy === 'by-checkout-date') return this.orderDateGroupedRowsFromDb(where, 'endDate');
    if (groupBy === 'by-approved-date') return this.orderDateGroupedRowsFromDb(where, 'settledAt');
    if (groupBy === 'by-type') {
      const groups = await this.prisma.order.groupBy({
        by: ['type'],
        where,
        _count: { _all: true },
        _sum: this.orderMetricSums(),
      });
      return groups
        .map((row) => this.orderMetricRow(String(row.type || 'Khác'), String(row.type || 'Khác'), this.groupCount(row), row._sum || {}))
        .sort((left, right) => right.revenue - left.revenue);
    }
    if (groupBy === 'by-branch') {
      const groups = await this.prisma.order.groupBy({
        by: ['branch'],
        where,
        _count: { _all: true },
        _sum: this.orderMetricSums(),
      });
      return groups
        .map((row) => this.orderMetricRow(String(row.branch || 'Chưa gắn chi nhánh'), String(row.branch || 'Chưa gắn chi nhánh'), this.groupCount(row), row._sum || {}))
        .sort((left, right) => right.revenue - left.revenue);
    }
    if (groupBy === 'by-agency') {
      const groups = await this.prisma.order.groupBy({
        by: ['agencyName'],
        where,
        _count: { _all: true },
        _sum: this.orderMetricSums(),
      });
      return groups
        .map((row) => this.orderMetricRow(String(row.agencyName || 'Khách trực tiếp'), String(row.agencyName || 'Khách trực tiếp'), this.groupCount(row), row._sum || {}))
        .sort((left, right) => right.revenue - left.revenue);
    }
    if (groupBy === 'by-department') {
      const groups = await this.prisma.order.groupBy({
        by: ['department'],
        where,
        _count: { _all: true },
        _sum: this.orderMetricSums(),
      });
      return groups
        .map((row) => this.orderMetricRow(String(row.department || 'Chưa gắn phòng ban'), String(row.department || 'Chưa gắn phòng ban'), this.groupCount(row), row._sum || {}))
        .sort((left, right) => right.revenue - left.revenue);
    }
    if (groupBy === 'by-market') {
      const groups = await this.prisma.order.groupBy({
        by: ['marketGroup'],
        where,
        _count: { _all: true },
        _sum: this.orderMetricSums(),
      });
      return groups
        .map((row) => this.orderMetricRow(String(row.marketGroup || 'Chưa gắn thị trường'), String(row.marketGroup || 'Chưa gắn thị trường'), this.groupCount(row), row._sum || {}))
        .sort((left, right) => right.revenue - left.revenue);
    }
    if (groupBy === 'by-employee') {
      const groups = await this.prisma.order.groupBy({
        by: ['operatorOwner', 'createdBy'],
        where,
        _count: { _all: true },
        _sum: this.orderMetricSums(),
      });
      const employeeRows = new Map<string, MetricRow>();
      for (const row of groups) {
        const key = String(row.operatorOwner || row.createdBy || 'Chưa gắn nhân viên');
        const current = employeeRows.get(key) || this.emptyRow(key, key);
        const metric = this.orderMetricRow(key, key, this.groupCount(row), row._sum || {});
        current.orderCount += metric.orderCount;
        current.customerCount += metric.customerCount;
        current.revenue += metric.revenue;
        current.paidAmount += metric.paidAmount;
        current.remainingRevenue += metric.remainingRevenue;
        current.cost += metric.cost;
        current.paidCost += metric.paidCost;
        current.remainingCost += metric.remainingCost;
        current.profit += metric.profit;
        current.commission += metric.commission;
        current.marginRate = current.revenue ? (current.profit / current.revenue) * 100 : 0;
        employeeRows.set(key, current);
      }
      return [...employeeRows.values()].sort((left, right) => right.revenue - left.revenue);
    }
    return [];
  }

  private async orderDateGroupedRowsFromDb(where: Prisma.OrderWhereInput, field: 'createdAt' | 'startDate' | 'endDate' | 'settledAt') {
    const groups = await this.prisma.order.groupBy({
      by: [field],
      where,
      _count: { _all: true },
      _sum: this.orderMetricSums(),
    });
    const rows = new Map<string, MetricRow>();
    for (const row of groups) {
      const value = row[field] as Date | null;
      const key = value ? value.toISOString().slice(0, 10) : 'NO_DATE';
      const current = rows.get(key) || this.emptyRow(key, key);
      const metric = this.orderMetricRow(key, key, this.groupCount(row), row._sum || {});
      current.orderCount += metric.orderCount;
      current.customerCount += metric.customerCount;
      current.revenue += metric.revenue;
      current.paidAmount += metric.paidAmount;
      current.remainingRevenue += metric.remainingRevenue;
      current.cost += metric.cost;
      current.paidCost += metric.paidCost;
      current.remainingCost += metric.remainingCost;
      current.profit += metric.profit;
      current.commission += metric.commission;
      current.marginRate = current.revenue ? (current.profit / current.revenue) * 100 : 0;
      rows.set(key, current);
    }
    return [...rows.values()].sort((left, right) => right.key.localeCompare(left.key));
  }

  private async tours(query: ReportQuery, user?: RequestUser) {
    this.assertTourQuery(query);
    return this.prisma.tour.findMany({
      where: branchDepartmentScopeWhere(this.tourWhere(query), user),
      include: {
        customers: true,
        revenues: true,
        costs: true,
        services: true,
        financeReceipts: { where: { deletedAt: null } },
        financePayments: { where: { deletedAt: null } },
      },
      orderBy: [{ createdAt: 'desc' }, { systemCode: 'asc' }],
      take: 1000,
    });
  }

  private financeOrderQuery(query: ReportQuery): ReportQuery {
    if (query.dateField === 'documentDate') {
      const { dateField, ...rest } = query;
      return rest;
    }
    return query;
  }

  private async financeReceiptRows(query: ReportQuery, user?: RequestUser) {
    return this.prisma.financeReceipt.findMany({
      where: this.financeReceiptWhere(query, user),
      select: this.financeReceiptSelect(),
      orderBy: [{ paymentDate: 'desc' }, { updatedAt: 'desc' }, { receiptCode: 'asc' }],
      take: 300,
    });
  }

  private financeReceiptWhere(query: ReportQuery, user?: RequestUser): Prisma.FinanceReceiptWhereInput {
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    const orderFilter = this.financeOrderRelationFilter(query);
    const searchOr: Prisma.FinanceReceiptWhereInput[] = contains
      ? [
          { receiptCode: contains },
          { receiptName: contains },
          { payerName: contains },
          { payerPhone: contains },
          { payerEmail: contains },
          { reason: contains },
          { partnerName: contains },
          { note: contains },
          { customer: { is: { fullName: contains } } },
          { customer: { is: { phone: contains } } },
          { orders: { some: { orderCode: contains } } },
          { orders: { some: { tourCode: contains } } },
          { orders: { some: { tourName: contains } } },
          { orders: { some: { order: { is: { OR: [{ systemCode: contains }, { tourCode: contains }, { name: contains }] } } } } },
        ]
      : [];
    return branchDepartmentScopeWhere<Prisma.FinanceReceiptWhereInput>({
      deletedAt: null,
      ...(orderFilter ? { orders: { some: { order: { is: orderFilter } } } } : {}),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.employee ? { assignedStaff: { contains: query.employee, mode: 'insensitive' } } : {}),
      ...(searchOr.length ? { OR: searchOr } : {}),
      ...this.dateRange('paymentDate', query.dateFrom || query.createdFrom || query.from, query.dateTo || query.createdTo || query.to),
    }, user);
  }

  private async financePaymentRows(query: ReportQuery, user?: RequestUser) {
    return this.prisma.financePayment.findMany({
      where: this.financePaymentWhere(query, user),
      select: this.financePaymentSelect(),
      orderBy: [{ paymentDate: 'desc' }, { updatedAt: 'desc' }, { voucherCode: 'asc' }],
      take: 300,
    });
  }

  private financePaymentWhere(query: ReportQuery, user?: RequestUser): Prisma.FinancePaymentWhereInput {
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    const orderFilter = this.financeOrderRelationFilter(query);
    const searchOr: Prisma.FinancePaymentWhereInput[] = contains
      ? [
          { voucherCode: contains },
          { voucherName: contains },
          { receiverName: contains },
          { receiverPhone: contains },
          { reason: contains },
          { partnerName: contains },
          { note: contains },
          { supplier: { is: { supplierCode: contains } } },
          { supplier: { is: { name: contains } } },
          { order: { is: { systemCode: contains } } },
          { order: { is: { tourCode: contains } } },
          { order: { is: { name: contains } } },
          { tour: { is: { systemCode: contains } } },
          { tour: { is: { tourCode: contains } } },
          { operationVoucher: { is: { voucherCode: contains } } },
          { operationVoucher: { is: { serviceName: contains } } },
        ]
      : [];
    return branchDepartmentScopeWhere<Prisma.FinancePaymentWhereInput>({
      deletedAt: null,
      ...(orderFilter ? { order: { is: orderFilter } } : {}),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.employee ? { assignedStaff: { contains: query.employee, mode: 'insensitive' } } : {}),
      ...(searchOr.length ? { OR: searchOr } : {}),
      ...this.dateRange('paymentDate', query.dateFrom || query.createdFrom || query.from, query.dateTo || query.createdTo || query.to),
    }, user);
  }

  private async financeCashflowRows(query: ReportQuery, user?: RequestUser) {
    return this.prisma.financeCashflowEntry.findMany({
      where: this.financeCashflowWhere(query, user),
      select: this.financeCashflowSelect(),
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      take: 1000,
    });
  }

  private financeCashflowWhere(query: ReportQuery, user?: RequestUser): Prisma.FinanceCashflowEntryWhereInput {
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    const orderFilter = this.financeOrderRelationFilter(query);
    const searchOr: Prisma.FinanceCashflowEntryWhereInput[] = contains
      ? [
          { sourceId: contains },
          { note: contains },
          { staff: contains },
          { order: { is: { systemCode: contains } } },
          { order: { is: { tourCode: contains } } },
          { order: { is: { name: contains } } },
          { tour: { is: { systemCode: contains } } },
          { tour: { is: { tourCode: contains } } },
          { customer: { is: { fullName: contains } } },
          { customer: { is: { phone: contains } } },
          { supplier: { is: { supplierCode: contains } } },
          { supplier: { is: { name: contains } } },
        ]
      : [];
    return branchDepartmentScopeWhere<Prisma.FinanceCashflowEntryWhereInput>({
      // receipt cashflow has no orderId, so it is matched through the receipt's order lines.
      ...(orderFilter ? { AND: [{ OR: [{ order: { is: orderFilter } }, { receipt: { is: { orders: { some: { order: { is: orderFilter } } } } } }] }] } : {}),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.employee ? { staff: { contains: query.employee, mode: 'insensitive' } } : {}),
      ...(searchOr.length ? { OR: searchOr } : {}),
      ...this.dateRange('paymentDate', query.dateFrom || query.createdFrom || query.from, query.dateTo || query.createdTo || query.to),
    }, user);
  }

  private async financeSummaryFromDb(query: ReportQuery, user?: RequestUser) {
    const [receiptCount, paymentCount, cashflowGroups] = await Promise.all([
      this.prisma.financeReceipt.count({ where: this.financeReceiptWhere(query, user) }),
      this.prisma.financePayment.count({ where: this.financePaymentWhere(query, user) }),
      this.prisma.financeCashflowEntry.groupBy({
        by: ['entryType', 'sourceType'],
        where: this.financeCashflowWhere(query, user),
        _sum: { amount: true },
      }),
    ]);
    const totalReceipt = cashflowGroups
      .filter((row) => row.entryType === 'RECEIPT')
      .reduce((sum, row) => sum + Number(row._sum.amount || 0), 0);
    const totalPayment = cashflowGroups
      .filter((row) => row.entryType === 'PAYMENT')
      .reduce((sum, row) => sum + Number(row._sum.amount || 0), 0);
    const netReceipt = cashflowGroups
      .filter((row) => row.sourceType === 'RECEIPT')
      .reduce((sum, row) => sum + Number(row._sum.amount || 0), 0) - cashflowGroups
      .filter((row) => row.sourceType === 'RECEIPT_REVERSAL')
      .reduce((sum, row) => sum + Number(row._sum.amount || 0), 0);
    const netPayment = cashflowGroups
      .filter((row) => row.sourceType === 'PAYMENT')
      .reduce((sum, row) => sum + Number(row._sum.amount || 0), 0) - cashflowGroups
      .filter((row) => row.sourceType === 'PAYMENT_REVERSAL')
      .reduce((sum, row) => sum + Number(row._sum.amount || 0), 0);
    return { totalReceipt, totalPayment, netReceipt, netPayment, netCashflow: totalReceipt - totalPayment, receiptCount, paymentCount };
  }

  private async financeCashflowByMonthFromDb(query: ReportQuery, user?: RequestUser) {
    const groups = await this.prisma.financeCashflowEntry.groupBy({
      by: ['paymentDate', 'entryType'],
      where: this.financeCashflowWhere(query, user),
      _sum: { amount: true },
    });
    const months = new Map<string, { period: string; received: number; paid: number; netCashflow: number }>();
    groups.forEach((row) => {
      const period = row.paymentDate ? row.paymentDate.toISOString().slice(0, 7) : 'NO_DATE';
      const current = months.get(period) || { period, received: 0, paid: 0, netCashflow: 0 };
      if (row.entryType === 'RECEIPT') current.received += Number(row._sum.amount || 0);
      if (row.entryType === 'PAYMENT') current.paid += Number(row._sum.amount || 0);
      current.netCashflow = current.received - current.paid;
      months.set(period, current);
    });
    return [...months.values()].sort((left, right) => right.period.localeCompare(left.period));
  }

  private financeOrderRows(orders: FinanceOrderReportRow[], receiptRows: FinanceReceiptReportRow[], paymentRows: FinancePaymentReportRow[], cashflowRows: FinanceCashflowReportRow[]) {
    const receiptsByOrder = new Map<string, { amount: number; count: number }>();
    const paymentsByOrder = new Map<string, { amount: number; count: number }>();
    const receiptCashflowByOrder = new Map<string, { amount: number; count: number }>();
    const paymentCashflowByOrder = new Map<string, { amount: number; count: number }>();

    receiptRows.forEach((receipt) => {
      if (receipt.approvalStatus !== 'APPROVED' || receipt.reversalOfId) return;
      receipt.orders.forEach((line) => {
        if (!line.orderId) return;
        const current = receiptsByOrder.get(line.orderId) || { amount: 0, count: 0 };
        current.amount += Number(line.amount || 0);
        current.count += 1;
        receiptsByOrder.set(line.orderId, current);
      });
    });

    paymentRows.forEach((payment) => {
      if (payment.approvalStatus !== 'APPROVED' || payment.reversalOfId || !payment.orderId) return;
      const current = paymentsByOrder.get(payment.orderId) || { amount: 0, count: 0 };
      current.amount += Number(payment.paymentAmount || 0);
      current.count += 1;
      paymentsByOrder.set(payment.orderId, current);
    });

    cashflowRows.forEach((entry) => {
      if (!entry.orderId) return;
      const target = entry.entryType === 'RECEIPT' ? receiptCashflowByOrder : entry.entryType === 'PAYMENT' ? paymentCashflowByOrder : null;
      if (!target) return;
      const current = target.get(entry.orderId) || { amount: 0, count: 0 };
      current.amount += Number(entry.amount || 0);
      current.count += 1;
      target.set(entry.orderId, current);
    });

    return orders.map((order) => {
      const revenue = Number(order.totalRevenue);
      const cost = Number(order.totalCost);
      const profit = Number(order.profit);
      const snapshotPaidAmount = Number(order.paidAmount);
      const snapshotPaidCost = Number(order.paidCost);
      const receiptDoc = receiptsByOrder.get(order.id) || { amount: 0, count: 0 };
      const paymentDoc = paymentsByOrder.get(order.id) || { amount: 0, count: 0 };
      const receiptCashflow = receiptCashflowByOrder.get(order.id) || { amount: 0, count: 0 };
      const paymentCashflow = paymentCashflowByOrder.get(order.id) || { amount: 0, count: 0 };
      const receipt = receiptDoc.count ? receiptDoc : receiptCashflow;
      const payment = paymentDoc.count ? paymentDoc : paymentCashflow;
      const paidAmount = receipt.amount;
      const paidCost = payment.amount;
      const remainingRevenue = Math.max(revenue - paidAmount, 0);
      const remainingCost = Math.max(cost - paidCost, 0);
      const hasReceiptEvidence = receiptDoc.count > 0 || receiptCashflow.count > 0;
      const hasPaymentEvidence = paymentDoc.count > 0 || paymentCashflow.count > 0;
      const isImportSnapshot = this.isTourKitImportSnapshot(order);
      const issues: string[] = [];

      if (remainingRevenue > 0 && (!isImportSnapshot || hasReceiptEvidence)) issues.push('C\u00f2n ph\u1ea3i thu ' + remainingRevenue.toLocaleString('vi-VN') + ' VND');
      if (remainingCost > 0 && (!isImportSnapshot || hasPaymentEvidence)) issues.push('C\u00f2n ph\u1ea3i chi ' + remainingCost.toLocaleString('vi-VN') + ' VND');
      if (!isImportSnapshot && Math.abs(snapshotPaidAmount - receipt.amount) > 1) issues.push('Th\u1ef1c thu \u0111\u01a1n h\u00e0ng l\u1ec7ch phi\u1ebfu thu ' + Math.abs(snapshotPaidAmount - receipt.amount).toLocaleString('vi-VN') + ' VND');
      if (!isImportSnapshot && Math.abs(snapshotPaidCost - payment.amount) > 1) issues.push('Th\u1ef1c chi \u0111\u01a1n h\u00e0ng l\u1ec7ch phi\u1ebfu chi ' + Math.abs(snapshotPaidCost - payment.amount).toLocaleString('vi-VN') + ' VND');

      return {
        key: order.id,
        orderId: order.id,
        label: order.systemCode + ' - ' + order.name,
        systemCode: order.systemCode,
        tourCode: order.tourCode,
        holdCode: order.holdCode,
        name: order.name,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        type: order.type,
        status: order.status,
        paymentStatus: order.paymentStatus,
        costStatus: order.costStatus,
        startDate: order.startDate,
        endDate: order.endDate,
        branch: order.branch,
        department: order.department,
        employee: order.operatorOwner || order.createdBy,
        orderCount: 1,
        customerCount: order.customerName || order.customerPhone ? 1 : 0,
        revenue,
        totalRevenue: revenue,
        paidAmount,
        remainingRevenue,
        cost,
        totalCost: cost,
        paidCost,
        remainingCost,
        profit,
        commission: Number(order.commission),
        marginRate: revenue ? (profit / revenue) * 100 : 0,
        snapshotPaidAmount,
        snapshotPaidCost,
        receiptAmount: receipt.amount,
        receiptCount: receipt.count,
        paymentAmount: payment.amount,
        paymentCount: payment.count,
        financeSource: isImportSnapshot && !hasReceiptEvidence && !hasPaymentEvidence ? 'tourkit_import_snapshot' : 'finance_evidence',
        issueCount: issues.length,
        issues,
      };
    });
  }

  private groupFinanceOrderRows(orderRows: any[], groupBy: string) {
    const rows = new Map<string, MetricRow>();
    orderRows.forEach((order) => {
      const { key, label } = this.groupKey(order, groupBy, 'day');
      const current = rows.get(key) || this.emptyRow(key, label);
      current.orderCount += 1;
      current.customerCount += order.customerName || order.customerPhone ? 1 : 0;
      current.revenue += Number(order.revenue);
      current.paidAmount += Number(order.paidAmount);
      current.remainingRevenue += Number(order.remainingRevenue);
      current.cost += Number(order.cost);
      current.paidCost += Number(order.paidCost);
      current.remainingCost += Number(order.remainingCost);
      current.profit += Number(order.profit);
      current.commission += Number(order.commission);
      current.marginRate = current.revenue ? (current.profit / current.revenue) * 100 : 0;
      rows.set(key, current);
    });
    const list = [...rows.values()].sort((a, b) => b.revenue - a.revenue);
    return { summary: this.metricSummary(list), rows: list };
  }

  private metricSummary(rows: MetricRow[]) {
    return rows.reduce(
      (summary, row) => {
        summary.totalRevenue += row.revenue;
        summary.paidAmount += row.paidAmount;
        summary.remainingRevenue += row.remainingRevenue;
        summary.totalCost += row.cost;
        summary.paidCost += row.paidCost;
        summary.remainingCost += row.remainingCost;
        summary.profit += row.profit;
        summary.commission += row.commission;
        summary.marginRate = summary.totalRevenue ? (summary.profit / summary.totalRevenue) * 100 : 0;
        return summary;
      },
      { totalRevenue: 0, paidAmount: 0, remainingRevenue: 0, totalCost: 0, paidCost: 0, remainingCost: 0, profit: 0, commission: 0, marginRate: 0 },
    );
  }

  private isTourKitImportSnapshot(order: { note?: string | null }) {
    return /TOURKIT_(ORDER|BOOKING)_IMPORT_/i.test(order.note || '') || /TourKit (order|booking) export/i.test(order.note || '');
  }

  private receiptRows(row: FinanceReceiptReportRow) {
    const firstOrder = row.orders[0];
    return {
      key: row.id,
      id: row.id,
      receiptCode: row.receiptCode,
      receiptName: row.receiptName,
      receiptType: row.receiptType,
      payerName: row.payerName || row.customer?.fullName || '',
      payerPhone: row.payerPhone || row.customer?.phone || '',
      paymentDate: row.paymentDate,
      paymentMethod: row.paymentMethod,
      approvalStatus: row.approvalStatus,
      totalAmount: Number(row.totalAmount),
      receiptAmount: Number(row.receiptAmount),
      branch: row.branch,
      assignedStaff: row.assignedStaff,
      orderId: firstOrder?.orderId || null,
      orderCode: firstOrder?.orderCode || '',
      tourCode: firstOrder?.tourCode || '',
      tourName: firstOrder?.tourName || '',
      orderCount: row.orders.filter((line) => line.orderId).length,
    };
  }

  private paymentRows(row: FinancePaymentReportRow) {
    return {
      key: row.id,
      id: row.id,
      voucherCode: row.voucherCode,
      voucherName: row.voucherName,
      voucherType: row.voucherType,
      receiverName: row.receiverName || row.supplier?.name || '',
      receiverPhone: row.receiverPhone || row.supplier?.phone || '',
      supplierName: row.supplier?.name || '',
      supplierCode: row.supplier?.supplierCode || '',
      paymentDate: row.paymentDate,
      paymentMethod: row.paymentMethod,
      approvalStatus: row.approvalStatus,
      totalAmount: Number(row.totalAmount),
      paymentAmount: Number(row.paymentAmount),
      branch: row.branch,
      assignedStaff: row.assignedStaff,
      orderId: row.orderId,
      orderCode: row.order?.systemCode || '',
      tourCode: row.tour?.tourCode || row.order?.tourCode || '',
      tourName: row.tour?.name || row.order?.name || '',
      operationVoucherCode: row.operationVoucher?.voucherCode || '',
    };
  }

  private orphanReceiptRows(rows: FinanceReceiptReportRow[]) {
    return rows
      .filter((row) => !row.reversalOfId && !row.orders.some((line) => line.orderId))
      .map((row) => this.receiptRows(row));
  }

  private orphanPaymentRows(rows: FinancePaymentReportRow[]) {
    return rows
      .filter((row) => !row.reversalOfId && !row.orderId)
      .map((row) => this.paymentRows(row));
  }

  private financeReconciliationRows(orderRows: any[], orphanReceiptRows: any[], orphanPaymentRows: any[]) {
    const orderIssues = orderRows
      .filter((row) => row.issueCount > 0)
      .map((row) => ({
        key: `ORDER:${row.orderId}`,
        type: 'ORDER',
        severity: row.remainingRevenue > 0 || row.remainingCost > 0 ? 'warning' : 'info',
        code: row.systemCode,
        title: row.name,
        customerName: row.customerName,
        amount: Math.max(row.remainingRevenue, row.remainingCost, Math.abs(row.paidAmount - row.receiptAmount), Math.abs(row.paidCost - row.paymentAmount)),
        issueCount: row.issueCount,
        issues: row.issues,
      }));
    const receiptIssues = orphanReceiptRows.map((row) => ({
      key: `RECEIPT:${row.id}`,
      type: 'ORPHAN_RECEIPT',
      severity: row.approvalStatus === 'APPROVED' ? 'warning' : 'info',
      code: row.receiptCode,
      title: row.receiptName,
      customerName: row.payerName,
      amount: row.receiptAmount,
      issueCount: 1,
      issues: ['Phiếu thu chưa gắn đơn/tour để đối soát doanh thu'],
    }));
    const paymentIssues = orphanPaymentRows.map((row) => ({
      key: `PAYMENT:${row.id}`,
      type: 'ORPHAN_PAYMENT',
      severity: row.approvalStatus === 'APPROVED' ? 'warning' : 'info',
      code: row.voucherCode,
      title: row.voucherName || row.receiverName,
      supplierName: row.supplierName || row.receiverName,
      amount: row.paymentAmount,
      issueCount: 1,
      issues: ['Phiếu chi chưa gắn đơn/tour để đối soát chi phí'],
    }));
    return [...orderIssues, ...receiptIssues, ...paymentIssues].slice(0, 300);
  }

  private cashflowByMonth(rows: FinanceCashflowReportRow[]) {
    const months = new Map<string, { period: string; received: number; paid: number; netCashflow: number }>();
    rows.forEach((row) => {
      const period = row.paymentDate ? row.paymentDate.toISOString().slice(0, 7) : 'NO_DATE';
      const current = months.get(period) || { period, received: 0, paid: 0, netCashflow: 0 };
      if (row.entryType === 'RECEIPT') current.received += Number(row.amount);
      if (row.entryType === 'PAYMENT') current.paid += Number(row.amount);
      current.netCashflow = current.received - current.paid;
      months.set(period, current);
    });
    return [...months.values()].sort((left, right) => right.period.localeCompare(left.period));
  }

  private orderWhere(query: ReportQuery): Prisma.OrderWhereInput {
    const dateField = this.normalizeDateField(query.dateField);
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    const employeeOr: Prisma.OrderWhereInput[] = query.employee
      ? [{ operatorOwner: { contains: query.employee, mode: 'insensitive' } }, { createdBy: { contains: query.employee, mode: 'insensitive' } }]
      : [];
    const searchOr: Prisma.OrderWhereInput[] = contains
      ? [
          { systemCode: contains },
          { tourCode: contains },
          { name: contains },
          { customerName: contains },
          { customerPhone: contains },
          { customerEmail: contains },
        ]
      : [];
    const and: Prisma.OrderWhereInput[] = [];
    if (employeeOr.length) and.push({ OR: employeeOr });
    if (searchOr.length) and.push({ OR: searchOr });
    return {
      deletedAt: null,
      NOT: [UNAPPROVED_HOTEL_BOOKINGS],
      ...(this.orderType(query.type) ? { type: this.orderType(query.type) } : {}),
      ...(this.orderPaymentStatus(query.paymentStatus) ? { paymentStatus: this.orderPaymentStatus(query.paymentStatus) } : {}),
      ...(this.orderCostStatus(query.costStatus) ? { costStatus: this.orderCostStatus(query.costStatus) } : {}),
      ...(this.orderStatus(query.status) ? { status: this.orderStatus(query.status) } : { status: { not: OrderStatus.CANCELLED } }),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.marketGroup ? { marketGroup: { contains: query.marketGroup, mode: 'insensitive' } } : {}),
      ...(query.agency ? { agencyName: { contains: query.agency, mode: 'insensitive' } } : {}),
      ...(query.customerType ? { customerType: { contains: query.customerType, mode: 'insensitive' } } : {}),
      ...(query.settled === 'true' ? { settledAt: { not: null } } : {}),
      ...(query.settled === 'false' ? { settledAt: null } : {}),
      ...(and.length ? { AND: and } : {}),
      ...this.dateRange(dateField, query.dateFrom || query.createdFrom, query.dateTo || query.createdTo),
    };
  }

  private tourWhere(query: ReportQuery): Prisma.TourWhereInput {
    const dateField = this.normalizeTourDateField(query.dateField);
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    const employeeOr: Prisma.TourWhereInput[] = query.employee
      ? [{ operatorOwner: { contains: query.employee, mode: 'insensitive' } }, { createdBy: { contains: query.employee, mode: 'insensitive' } }]
      : [];
    const searchOr: Prisma.TourWhereInput[] = contains
      ? [
          { systemCode: contains },
          { tourCode: contains },
          { name: contains },
          { customers: { some: { name: contains } } },
        ]
      : [];
    const and: Prisma.TourWhereInput[] = [];
    if (employeeOr.length) and.push({ OR: employeeOr });
    if (searchOr.length) and.push({ OR: searchOr });
    return {
      deletedAt: null,
      ...(query.tourId ? { id: query.tourId } : {}),
      ...(this.tourType(query.type) ? { type: this.tourType(query.type) } : {}),
      ...(this.tourPaymentStatus(query.paymentStatus) ? { paymentStatus: this.tourPaymentStatus(query.paymentStatus) } : {}),
      ...(this.tourStatus(query.status) ? { status: this.tourStatus(query.status) } : {}),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.marketGroup ? { marketGroup: { contains: query.marketGroup, mode: 'insensitive' } } : {}),
      ...(and.length ? { AND: and } : {}),
      ...this.dateRange(dateField, query.dateFrom || query.createdFrom, query.dateTo || query.createdTo),
    };
  }

  private customerDebtWhere(query: ReportQuery): Prisma.CustomerLedgerEntryWhereInput {
    const orderWhere = this.orderRelationWhere(query);
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    return {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.tourId ? { tourId: query.tourId } : {}),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.employee ? { staff: { contains: query.employee, mode: 'insensitive' } } : {}),
      ...(Object.keys(orderWhere).length ? { order: { is: orderWhere } } : {}),
      ...(contains
        ? {
            OR: [
              { documentCode: contains },
              { description: contains },
              { customer: { is: { code: contains } } },
              { customer: { is: { fullName: contains } } },
              { customer: { is: { phone: contains } } },
              { order: { is: { systemCode: contains } } },
              { tour: { is: { systemCode: contains } } },
              { tour: { is: { tourCode: contains } } },
            ],
          }
        : {}),
      ...this.dateRange('documentDate', query.dateFrom || query.createdFrom || query.from, query.dateTo || query.createdTo || query.to),
    };
  }

  private supplierDebtWhere(query: ReportQuery): Prisma.SupplierLedgerEntryWhereInput {
    const orderWhere = this.orderRelationWhere(query);
    const search = normalizeListSearch(query.search);
    const contains = search ? containsSearch(search) : undefined;
    return {
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.tourId ? { tourId: query.tourId } : {}),
      ...(query.branch ? { branch: { contains: query.branch, mode: 'insensitive' } } : {}),
      ...(query.department ? { department: { contains: query.department, mode: 'insensitive' } } : {}),
      ...(query.employee ? { staff: { contains: query.employee, mode: 'insensitive' } } : {}),
      ...(Object.keys(orderWhere).length ? { order: { is: orderWhere } } : {}),
      ...(query.supplier ? { supplier: { is: { name: { contains: query.supplier, mode: 'insensitive' } } } } : {}),
      ...(contains
        ? {
            OR: [
              { documentCode: contains },
              { description: contains },
              { supplier: { is: { supplierCode: contains } } },
              { supplier: { is: { name: contains } } },
              { supplier: { is: { phone: contains } } },
              { order: { is: { systemCode: contains } } },
              { tour: { is: { systemCode: contains } } },
              { tour: { is: { tourCode: contains } } },
              { operationVoucher: { is: { voucherCode: contains } } },
              { operationVoucher: { is: { serviceName: contains } } },
            ],
          }
        : {}),
      ...this.dateRange('documentDate', query.dateFrom || query.createdFrom || query.from, query.dateTo || query.createdTo || query.to),
    };
  }

  private operationVoucherScopeWhere(where: Prisma.OperationVoucherWhereInput, user?: RequestUser): Prisma.OperationVoucherWhereInput {
    if (!user) return where;
    const permissions = userPermissions(user);
    if (permissions.has('*') || permissions.has('data.scope.all')) return where;
    return {
      AND: [
        where,
        {
          OR: [
            { order: { is: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ deletedAt: null }, user) } },
            { tour: { is: branchDepartmentScopeWhere<Prisma.TourWhereInput>({ deletedAt: null }, user) } },
            { booking: { is: this.bookingScopeWhere({}, user) } },
          ],
        },
      ],
    };
  }

  private bookingScopeWhere(where: Prisma.BookingWhereInput, user?: RequestUser): Prisma.BookingWhereInput {
    if (!user) return where;
    const permissions = userPermissions(user);
    if (permissions.has('*') || permissions.has('data.scope.all')) return where;
    return {
      AND: [
        where,
        {
          OR: [
            { customer: { is: branchDepartmentScopeWhere<Prisma.CustomerWhereInput>({ mergedIntoId: null }, user) } },
            { order: { is: branchDepartmentScopeWhere<Prisma.OrderWhereInput>({ deletedAt: null }, user) } },
            { tour: { is: branchDepartmentScopeWhere<Prisma.TourWhereInput>({ deletedAt: null }, user) } },
          ],
        },
      ],
    };
  }

  private orderRelationWhere(query: ReportQuery): Prisma.OrderWhereInput {
    return {
      ...(this.orderType(query.type) ? { type: this.orderType(query.type) } : {}),
      ...(this.orderPaymentStatus(query.paymentStatus) ? { paymentStatus: this.orderPaymentStatus(query.paymentStatus) } : {}),
      ...(this.orderCostStatus(query.costStatus) ? { costStatus: this.orderCostStatus(query.costStatus) } : {}),
      ...(this.orderStatus(query.status) ? { status: this.orderStatus(query.status) } : {}),
      ...(query.marketGroup ? { marketGroup: { contains: query.marketGroup, mode: 'insensitive' } } : {}),
      ...(query.agency ? { agencyName: { contains: query.agency, mode: 'insensitive' } } : {}),
      ...(query.customerType ? { customerType: { contains: query.customerType, mode: 'insensitive' } } : {}),
      ...(query.settled === 'true' ? { settledAt: { not: null } } : {}),
      ...(query.settled === 'false' ? { settledAt: null } : {}),
    };
  }

  private financeOrderRelationFilter(query: ReportQuery): Prisma.OrderWhereInput | null {
    const where = this.orderRelationWhere(query);
    return Object.keys(where).length ? where : null;
  }

  private groupOrders(orders: Order[], groupBy: string, dateMode: 'day' | 'month' = 'day') {
    const rows = new Map<string, MetricRow>();
    orders.forEach((order) => {
      const { key, label } = this.groupKey(order, groupBy, dateMode);
      const current = rows.get(key) || this.emptyRow(key, label);
      current.orderCount += 1;
      current.customerCount += order.customerPhone || order.customerEmail || order.customerName ? 1 : 0;
      current.revenue += Number(order.totalRevenue);
      current.paidAmount += Number(order.paidAmount);
      current.remainingRevenue += Number(order.remainingRevenue);
      current.cost += Number(order.totalCost);
      current.paidCost += Number(order.paidCost);
      current.remainingCost += Number(order.remainingCost);
      current.profit += Number(order.profit);
      current.commission += Number(order.commission);
      current.marginRate = current.revenue ? (current.profit / current.revenue) * 100 : 0;
      rows.set(key, current);
    });
    const list = [...rows.values()].sort((a, b) => b.revenue - a.revenue);
    return { summary: this.summary(orders), rows: list };
  }

  private groupTours(tours: TourFinanceRow[], groupBy: string, dateMode: 'day' | 'month' = 'day') {
    const rows = new Map<string, MetricRow>();
    tours.forEach((tour) => {
      const { key, label } = this.groupTourKey(tour, groupBy, dateMode);
      const current = rows.get(key) || this.emptyRow(key, label);
      const revenue = this.tourRevenue(tour);
      const paidAmount = this.tourPaidAmount(tour);
      const cost = this.tourCost(tour);
      const paidCost = this.tourPaidCost(tour);
      current.orderCount += 1;
      current.customerCount += tour.customers.length ? 1 : 0;
      current.revenue += revenue;
      current.paidAmount += paidAmount;
      current.remainingRevenue += Math.max(revenue - paidAmount, 0);
      current.cost += cost;
      current.paidCost += paidCost;
      current.remainingCost += Math.max(cost - paidCost, 0);
      current.profit += revenue - cost;
      current.marginRate = current.revenue ? (current.profit / current.revenue) * 100 : 0;
      rows.set(key, current);
    });
    const list = [...rows.values()].sort((a, b) => b.revenue - a.revenue);
    return { summary: this.tourFinanceSummary(tours), rows: list };
  }

  private async customerDebtRowsFromDb(where: Prisma.CustomerLedgerEntryWhereInput, take: number) {
    const grouped = await this.prisma.customerLedgerEntry.groupBy({
      by: ['customerId'],
      where,
      _count: { _all: true },
      _sum: { debitAmount: true, creditAmount: true },
    });
    const rows = grouped
      .map((row) => {
        const debitTotal = Number(row._sum.debitAmount ?? 0);
        const creditTotal = Number(row._sum.creditAmount ?? 0);
        return { customerId: row.customerId, entryCount: this.groupCount(row), debitTotal, creditTotal, balance: debitTotal - creditTotal };
      })
      .filter((row) => row.balance !== 0)
      .sort((left, right) => right.balance - left.balance)
      .slice(0, take);
    const customerIds = rows.map((row) => row.customerId).filter(Boolean);
    if (!customerIds.length) return [];
    const scopedWhere: Prisma.CustomerLedgerEntryWhereInput = { AND: [where, { customerId: { in: customerIds } }] };
    const [customers, orderGroups, tourGroups, recentEntries] = await Promise.all([
      this.prisma.customer.findMany({
        where: { id: { in: customerIds } },
        select: { id: true, code: true, fullName: true, phone: true },
      }),
      this.prisma.customerLedgerEntry.groupBy({ by: ['customerId', 'orderId'], where: { AND: [scopedWhere, { orderId: { not: null } }] } }),
      this.prisma.customerLedgerEntry.groupBy({ by: ['customerId', 'tourId'], where: { AND: [scopedWhere, { tourId: { not: null } }] } }),
      this.prisma.customerLedgerEntry.findMany({
        where: scopedWhere,
        select: {
          customerId: true,
          orderId: true,
          tourId: true,
          order: { select: { systemCode: true } },
          tour: { select: { systemCode: true } },
        },
        orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
        take,
      }),
    ]);
    const customersById = new Map(customers.map((customer) => [customer.id, customer]));
    const orderIdsByCustomer = new Map<string, Set<string>>();
    const orderCodesByCustomer = new Map<string, Set<string>>();
    const addOrderId = (customerId: string | null, value?: string | null) => {
      if (!customerId || !value) return;
      const set = orderIdsByCustomer.get(customerId) || new Set<string>();
      set.add(value);
      orderIdsByCustomer.set(customerId, set);
    };
    for (const row of orderGroups) addOrderId(row.customerId, row.orderId);
    for (const row of tourGroups) addOrderId(row.customerId, row.tourId);
    for (const entry of recentEntries) {
      if (!entry.customerId) continue;
      const codes = orderCodesByCustomer.get(entry.customerId) || new Set<string>();
      if (entry.order?.systemCode) codes.add(entry.order.systemCode);
      if (entry.tour?.systemCode) codes.add(entry.tour.systemCode);
      orderCodesByCustomer.set(entry.customerId, codes);
    }
    return rows.map((row) => {
      const customer = customersById.get(row.customerId);
      const orderCodes = [...(orderCodesByCustomer.get(row.customerId) || new Set<string>())];
      const orderIds = [...(orderIdsByCustomer.get(row.customerId) || new Set<string>())];
      const customerName = customer?.fullName || 'Chưa có khách';
      const customerCode = customer?.code || '';
      return {
        key: row.customerId,
        customerId: row.customerId,
        customerCode,
        customerName,
        customerPhone: customer?.phone || '',
        label: `${customerName} - ${customerCode || 'Chưa có mã KH'}`,
        entryCount: row.entryCount,
        orderCount: orderIds.length || row.entryCount,
        customerCount: 1,
        revenue: row.debitTotal,
        paidAmount: row.creditTotal,
        remainingRevenue: row.balance,
        totalRevenue: row.debitTotal,
        debitTotal: row.debitTotal,
        creditTotal: row.creditTotal,
        balance: row.balance,
        cost: 0,
        paidCost: 0,
        remainingCost: 0,
        profit: 0,
        commission: 0,
        marginRate: 0,
        systemCode: orderCodes.join(', '),
        orderCodes,
        orderIds,
      };
    });
  }

  private async supplierDebtRowsFromDb(where: Prisma.SupplierLedgerEntryWhereInput, take: number) {
    const grouped = await this.prisma.supplierLedgerEntry.groupBy({
      by: ['supplierId'],
      where,
      _count: { _all: true },
      _sum: { debitAmount: true, creditAmount: true },
    });
    const rows = grouped
      .map((row) => {
        const paidAmount = Number(row._sum.debitAmount ?? 0);
        const totalPurchase = Number(row._sum.creditAmount ?? 0);
        return { supplierId: row.supplierId, entryCount: this.groupCount(row), debitTotal: totalPurchase, creditTotal: paidAmount, balance: totalPurchase - paidAmount };
      })
      .filter((row) => row.balance !== 0)
      .sort((left, right) => right.balance - left.balance)
      .slice(0, take);
    const supplierIds = rows.map((row) => row.supplierId).filter(Boolean);
    if (!supplierIds.length) return [];
    const scopedWhere: Prisma.SupplierLedgerEntryWhereInput = { AND: [where, { supplierId: { in: supplierIds } }] };
    const [suppliers, orderGroups, tourGroups, voucherGroups, recentEntries] = await Promise.all([
      this.prisma.supplier.findMany({
        where: { id: { in: supplierIds }, deletedAt: null },
        select: { id: true, supplierCode: true, name: true, phone: true, category: { select: { name: true } } },
      }),
      this.prisma.supplierLedgerEntry.groupBy({ by: ['supplierId', 'orderId'], where: { AND: [scopedWhere, { orderId: { not: null } }] } }),
      this.prisma.supplierLedgerEntry.groupBy({ by: ['supplierId', 'tourId'], where: { AND: [scopedWhere, { tourId: { not: null } }] } }),
      this.prisma.supplierLedgerEntry.groupBy({ by: ['supplierId', 'operationVoucherId'], where: { AND: [scopedWhere, { operationVoucherId: { not: null } }] } }),
      this.prisma.supplierLedgerEntry.findMany({
        where: scopedWhere,
        select: {
          supplierId: true,
          operationVoucherId: true,
          operationVoucher: { select: { voucherCode: true, serviceType: true } },
        },
        orderBy: [{ documentDate: 'desc' }, { createdAt: 'desc' }],
        take,
      }),
    ]);
    const suppliersById = new Map(suppliers.map((supplier) => [supplier.id, supplier]));
    const orderIdsBySupplier = new Map<string, Set<string>>();
    const voucherIdsBySupplier = new Map<string, Set<string>>();
    const voucherCodesBySupplier = new Map<string, Set<string>>();
    const voucherTypeBySupplier = new Map<string, string>();
    const addOrderId = (supplierId: string | null, value?: string | null) => {
      if (!supplierId || !value) return;
      const set = orderIdsBySupplier.get(supplierId) || new Set<string>();
      set.add(value);
      orderIdsBySupplier.set(supplierId, set);
    };
    const addVoucherId = (supplierId: string | null, value?: string | null) => {
      if (!supplierId || !value) return;
      const set = voucherIdsBySupplier.get(supplierId) || new Set<string>();
      set.add(value);
      voucherIdsBySupplier.set(supplierId, set);
    };
    for (const row of orderGroups) addOrderId(row.supplierId, row.orderId);
    for (const row of tourGroups) addOrderId(row.supplierId, row.tourId);
    for (const row of voucherGroups) addVoucherId(row.supplierId, row.operationVoucherId);
    for (const entry of recentEntries) {
      if (!entry.supplierId) continue;
      const codes = voucherCodesBySupplier.get(entry.supplierId) || new Set<string>();
      if (entry.operationVoucher?.voucherCode) codes.add(entry.operationVoucher.voucherCode);
      voucherCodesBySupplier.set(entry.supplierId, codes);
      if (entry.operationVoucher?.serviceType && !voucherTypeBySupplier.get(entry.supplierId)) {
        voucherTypeBySupplier.set(entry.supplierId, entry.operationVoucher.serviceType);
      }
    }
    return rows.map((row) => {
      const supplier = suppliersById.get(row.supplierId);
      const orderIds = [...(orderIdsBySupplier.get(row.supplierId) || new Set<string>())];
      const voucherIds = [...(voucherIdsBySupplier.get(row.supplierId) || new Set<string>())];
      const voucherCodes = [...(voucherCodesBySupplier.get(row.supplierId) || new Set<string>())];
      const supplierName = supplier?.name || 'Chưa gắn NCC';
      return {
        key: row.supplierId,
        supplierId: row.supplierId,
        supplierCode: supplier?.supplierCode || '',
        supplierName,
        supplierType: supplier?.category?.name || voucherTypeBySupplier.get(row.supplierId) || '',
        label: supplierName,
        entryCount: row.entryCount,
        voucherCount: voucherIds.length || row.entryCount,
        orderCount: orderIds.length,
        customerCount: 0,
        revenue: 0,
        paidAmount: row.creditTotal,
        remainingRevenue: 0,
        totalPurchase: row.debitTotal,
        totalCost: row.debitTotal,
        cost: row.debitTotal,
        paidCost: row.creditTotal,
        remainingAmount: row.balance,
        remainingCost: row.balance,
        profit: -row.balance,
        commission: 0,
        marginRate: 0,
        debitTotal: row.debitTotal,
        creditTotal: row.creditTotal,
        balance: row.balance,
        voucherCodes,
        voucherIds,
        orderIds,
      };
    });
  }

  private customerDebtRows(entries: any[]) {
    const rows = new Map<string, any>();
    entries.forEach((entry) => {
      const key = entry.customerId;
      const current = rows.get(key) || {
        key,
        customerId: entry.customerId,
        customerCode: entry.customer?.code || '',
        customerName: entry.customer?.fullName || 'Chưa có khách',
        customerPhone: entry.customer?.phone || '',
        label: `${entry.customer?.fullName || 'Chưa có khách'} - ${entry.customer?.code || 'Chưa có mã KH'}`,
        orderIds: new Set<string>(),
        orderCodes: new Set<string>(),
        entryCount: 0,
        orderCount: 0,
        customerCount: 1,
        revenue: 0,
        paidAmount: 0,
        remainingRevenue: 0,
        cost: 0,
        paidCost: 0,
        remainingCost: 0,
        profit: 0,
        commission: 0,
        marginRate: 0,
      };
      current.entryCount += 1;
      current.revenue += Number(entry.debitAmount);
      current.paidAmount += Number(entry.creditAmount);
      current.remainingRevenue = current.revenue - current.paidAmount;
      if (entry.orderId) current.orderIds.add(entry.orderId);
      if (entry.order?.systemCode) current.orderCodes.add(entry.order.systemCode);
      if (entry.tourId) current.orderIds.add(entry.tourId);
      if (entry.tour?.systemCode) current.orderCodes.add(entry.tour.systemCode);
      rows.set(key, current);
    });
    return [...rows.values()]
      .map((row) => {
        const orderCodes = [...row.orderCodes];
        return {
          ...row,
          orderCount: row.orderIds.size || row.entryCount,
          systemCode: orderCodes.join(', '),
          orderCodes,
          orderIds: [...row.orderIds],
          totalRevenue: row.revenue,
          debitTotal: row.revenue,
          creditTotal: row.paidAmount,
          balance: row.remainingRevenue,
        };
      })
      .filter((row) => row.balance !== 0)
      .sort((left, right) => right.balance - left.balance);
  }

  private supplierDebtRows(entries: any[]) {
    const rows = new Map<string, any>();
    entries.forEach((entry) => {
      const key = entry.supplierId;
      const current = rows.get(key) || {
        key,
        supplierId: entry.supplierId,
        supplierCode: entry.supplier?.supplierCode || '',
        supplierName: entry.supplier?.name || 'Chưa gắn NCC',
        supplierType: entry.supplier?.category?.name || entry.operationVoucher?.serviceType || '',
        label: entry.supplier?.name || 'Chưa gắn NCC',
        orderIds: new Set<string>(),
        voucherIds: new Set<string>(),
        voucherCodes: new Set<string>(),
        entryCount: 0,
        voucherCount: 0,
        orderCount: 0,
        customerCount: 0,
        revenue: 0,
        paidAmount: 0,
        remainingRevenue: 0,
        totalPurchase: 0,
        totalCost: 0,
        cost: 0,
        paidCost: 0,
        remainingAmount: 0,
        remainingCost: 0,
        profit: 0,
        commission: 0,
        marginRate: 0,
      };
      current.entryCount += 1;
      current.totalPurchase += Number(entry.creditAmount);
      current.paidAmount += Number(entry.debitAmount);
      current.paidCost = current.paidAmount;
      current.totalCost = current.totalPurchase;
      current.cost = current.totalPurchase;
      current.remainingAmount = current.totalPurchase - current.paidAmount;
      current.remainingCost = current.remainingAmount;
      current.profit = -current.remainingAmount;
      if (entry.orderId) current.orderIds.add(entry.orderId);
      if (entry.tourId) current.orderIds.add(entry.tourId);
      if (entry.operationVoucherId) current.voucherIds.add(entry.operationVoucherId);
      if (entry.operationVoucher?.voucherCode) current.voucherCodes.add(entry.operationVoucher.voucherCode);
      rows.set(key, current);
    });
    return [...rows.values()]
      .map((row) => ({
        ...row,
        orderCount: row.orderIds.size,
        voucherCount: row.voucherIds.size || row.entryCount,
        voucherCodes: [...row.voucherCodes],
        voucherIds: [...row.voucherIds],
        orderIds: [...row.orderIds],
        debitTotal: row.totalPurchase,
        creditTotal: row.paidAmount,
        balance: row.remainingAmount,
      }))
      .filter((row) => row.balance !== 0)
      .sort((left, right) => right.balance - left.balance);
  }

  private customerDebtSummary(rows: any[]) {
    const totalRevenue = this.sum(rows, 'revenue');
    const paidAmount = this.sum(rows, 'paidAmount');
    const remainingRevenue = this.sum(rows, 'remainingRevenue');
    return {
      totalRevenue,
      paidAmount,
      remainingRevenue,
      totalCost: 0,
      paidCost: 0,
      remainingCost: 0,
      profit: 0,
      commission: 0,
      marginRate: 0,
      debit: totalRevenue,
      credit: paidAmount,
      balance: remainingRevenue,
      count: rows.length,
      orderCount: this.sum(rows, 'orderCount'),
      customerCount: rows.length,
    };
  }

  private async customerDebtSummaryFromDb(where: Prisma.CustomerLedgerEntryWhereInput) {
    const groups = await this.prisma.customerLedgerEntry.groupBy({
      by: ['customerId'],
      where,
      _sum: { debitAmount: true, creditAmount: true },
    });
    const activeCustomerIds = new Set<string>();
    const summary = groups.reduce(
      (total, row) => {
        const revenue = Number(row._sum.debitAmount ?? 0);
        const paidAmount = Number(row._sum.creditAmount ?? 0);
        const balance = revenue - paidAmount;
        if (balance === 0) return total;
        if (row.customerId) activeCustomerIds.add(row.customerId);
        total.totalRevenue += revenue;
        total.paidAmount += paidAmount;
        total.remainingRevenue += balance;
        return total;
      },
      { totalRevenue: 0, paidAmount: 0, remainingRevenue: 0 },
    );
    const scopedWhere = activeCustomerIds.size ? { AND: [where, { customerId: { in: [...activeCustomerIds] } }] } : { AND: [where, { id: '__NO_ACTIVE_CUSTOMER_DEBT__' }] };
    const [orderIds, tourIds] = await Promise.all([
      this.prisma.customerLedgerEntry.groupBy({ by: ['orderId'], where: { AND: [scopedWhere, { orderId: { not: null } }] } }),
      this.prisma.customerLedgerEntry.groupBy({ by: ['tourId'], where: { AND: [scopedWhere, { tourId: { not: null } }] } }),
    ]);
    const orderKeys = new Set<string>();
    for (const row of orderIds) if (row.orderId) orderKeys.add(row.orderId);
    for (const row of tourIds) if (row.tourId) orderKeys.add(row.tourId);
    return {
      ...summary,
      totalCost: 0,
      paidCost: 0,
      remainingCost: 0,
      profit: 0,
      commission: 0,
      marginRate: 0,
      debit: summary.totalRevenue,
      credit: summary.paidAmount,
      balance: summary.remainingRevenue,
      count: activeCustomerIds.size,
      orderCount: orderKeys.size,
      customerCount: activeCustomerIds.size,
    };
  }

  private supplierDebtSummary(rows: any[]) {
    const totalPurchase = this.sum(rows, 'totalPurchase');
    const paidAmount = this.sum(rows, 'paidAmount');
    const remainingAmount = this.sum(rows, 'remainingAmount');
    return {
      supplierCount: rows.length,
      totalPurchase,
      paidAmount,
      remainingAmount,
      totalRevenue: 0,
      remainingRevenue: 0,
      totalCost: totalPurchase,
      paidCost: paidAmount,
      remainingCost: remainingAmount,
      profit: -remainingAmount,
      commission: 0,
      marginRate: 0,
      debit: totalPurchase,
      credit: paidAmount,
      balance: remainingAmount,
      count: rows.length,
      orderCount: this.sum(rows, 'orderCount'),
      voucherCount: this.sum(rows, 'voucherCount'),
    };
  }

  private async supplierDebtSummaryFromDb(where: Prisma.SupplierLedgerEntryWhereInput) {
    const groups = await this.prisma.supplierLedgerEntry.groupBy({
      by: ['supplierId'],
      where,
      _sum: { debitAmount: true, creditAmount: true },
    });
    const activeSupplierIds = new Set<string>();
    const summary = groups.reduce(
      (total, row) => {
        const paidAmount = Number(row._sum.debitAmount ?? 0);
        const totalPurchase = Number(row._sum.creditAmount ?? 0);
        const remainingAmount = totalPurchase - paidAmount;
        if (remainingAmount === 0) return total;
        if (row.supplierId) activeSupplierIds.add(row.supplierId);
        total.totalPurchase += totalPurchase;
        total.paidAmount += paidAmount;
        total.remainingAmount += remainingAmount;
        return total;
      },
      { totalPurchase: 0, paidAmount: 0, remainingAmount: 0 },
    );
    const scopedWhere = activeSupplierIds.size ? { AND: [where, { supplierId: { in: [...activeSupplierIds] } }] } : { AND: [where, { id: '__NO_ACTIVE_SUPPLIER_DEBT__' }] };
    const [orderIds, tourIds, voucherIds] = await Promise.all([
      this.prisma.supplierLedgerEntry.groupBy({ by: ['orderId'], where: { AND: [scopedWhere, { orderId: { not: null } }] } }),
      this.prisma.supplierLedgerEntry.groupBy({ by: ['tourId'], where: { AND: [scopedWhere, { tourId: { not: null } }] } }),
      this.prisma.supplierLedgerEntry.groupBy({ by: ['operationVoucherId'], where: { AND: [scopedWhere, { operationVoucherId: { not: null } }] } }),
    ]);
    const orderKeys = new Set<string>();
    for (const row of orderIds) if (row.orderId) orderKeys.add(row.orderId);
    for (const row of tourIds) if (row.tourId) orderKeys.add(row.tourId);
    return {
      supplierCount: activeSupplierIds.size,
      ...summary,
      totalRevenue: 0,
      remainingRevenue: 0,
      totalCost: summary.totalPurchase,
      paidCost: summary.paidAmount,
      remainingCost: summary.remainingAmount,
      profit: -summary.remainingAmount,
      commission: 0,
      marginRate: 0,
      debit: summary.totalPurchase,
      credit: summary.paidAmount,
      balance: summary.remainingAmount,
      count: activeSupplierIds.size,
      orderCount: orderKeys.size,
      voucherCount: voucherIds.filter((row) => row.operationVoucherId).length,
    };
  }

  private groupKey(order: Order, groupBy: string, dateMode: 'day' | 'month') {
    if (groupBy === 'by-checkin-date') return this.dateKey(order.startDate, dateMode);
    if (groupBy === 'by-checkout-date') return this.dateKey(order.endDate, dateMode);
    if (groupBy === 'by-approved-date') return this.dateKey(order.settledAt || order.updatedAt, dateMode);
    if (groupBy === 'by-employee') return this.textKey(order.operatorOwner || order.createdBy, 'Chưa gắn nhân viên');
    if (groupBy === 'by-agency') return this.textKey(order.agencyName, 'Khách trực tiếp');
    if (groupBy === 'by-branch') return this.textKey(order.branch, 'Chưa gắn chi nhánh');
    if (groupBy === 'by-department') return this.textKey(order.department, 'Chưa gắn phòng ban');
    if (groupBy === 'by-market') return this.textKey(order.marketGroup, 'Chưa gắn thị trường');
    if (groupBy === 'by-type') return this.textKey(order.type, 'Khác');
    return this.dateKey(order.createdAt, dateMode);
  }

  private groupTourKey(tour: TourFinanceRow, groupBy: string, dateMode: 'day' | 'month') {
    if (groupBy === 'by-checkin-date') return this.dateKey(tour.startDate, dateMode);
    if (groupBy === 'by-checkout-date') return this.dateKey(tour.endDate, dateMode);
    if (groupBy === 'by-approved-date') return this.dateKey(tour.closedAt || tour.updatedAt, dateMode);
    if (groupBy === 'by-employee') return this.textKey(tour.operatorOwner || tour.createdBy, 'Chua gan nhan vien');
    if (groupBy === 'by-agency') return this.textKey('Khach truc tiep', 'Khach truc tiep');
    if (groupBy === 'by-branch') return this.textKey(tour.branch, 'Chua gan chi nhanh');
    if (groupBy === 'by-department') return this.textKey(tour.department, 'Chua gan phong ban');
    if (groupBy === 'by-market') return this.textKey(tour.marketGroup, 'Chua gan thi truong');
    if (groupBy === 'by-type') return this.textKey(tour.type, 'Khac');
    return this.dateKey(tour.createdAt, dateMode);
  }

  private orderType(value?: string): OrderType | undefined {
    if (!value) return undefined;
    if (!ORDER_TYPES.has(value)) throw new BadRequestException('type is not valid for Order reports');
    return value as OrderType;
  }

  private tourType(value?: string): TourType | undefined {
    if (!value) return undefined;
    if (!TOUR_TYPES.has(value)) throw new BadRequestException('type is not valid for Tour reports');
    return value as TourType;
  }

  private orderStatus(value?: string): OrderStatus | undefined {
    if (!value) return undefined;
    if (!ORDER_STATUSES.has(value)) throw new BadRequestException('status is not valid for Order reports');
    return value as OrderStatus;
  }

  private tourStatus(value?: string): TourStatus | undefined {
    if (!value) return undefined;
    if (!TOUR_STATUSES.has(value)) throw new BadRequestException('status is not valid for Tour reports');
    return value as TourStatus;
  }

  private orderPaymentStatus(value?: string): OrderPaymentStatus | undefined {
    if (!value) return undefined;
    if (!ORDER_PAYMENT_STATUSES.has(value)) throw new BadRequestException('paymentStatus is not valid for Order reports');
    return value as OrderPaymentStatus;
  }

  private tourPaymentStatus(value?: string): PaymentStatus | undefined {
    if (!value) return undefined;
    if (!TOUR_PAYMENT_STATUSES.has(value)) throw new BadRequestException('paymentStatus is not valid for Tour reports');
    return value as PaymentStatus;
  }

  private orderCostStatus(value?: string): OrderCostStatus | undefined {
    if (!value) return undefined;
    if (!ORDER_COST_STATUSES.has(value)) throw new BadRequestException('costStatus is not valid for Order reports');
    return value as OrderCostStatus;
  }

  private assertOrderQuery(query: ReportQuery) {
    this.orderType(query.type);
    this.orderStatus(query.status);
    this.orderPaymentStatus(query.paymentStatus);
    this.orderCostStatus(query.costStatus);
    this.normalizeDateField(query.dateField);
  }

  private assertTourQuery(query: ReportQuery) {
    this.tourType(query.type);
    this.tourStatus(query.status);
    this.tourPaymentStatus(query.paymentStatus);
    this.normalizeTourDateField(query.dateField);
    if (query.costStatus) throw new BadRequestException('costStatus is not valid for Tour reports');
  }

  private assertFinanceQuery(query: ReportQuery) {
    this.orderType(query.type);
    this.orderStatus(query.status);
    this.orderPaymentStatus(query.paymentStatus);
    this.orderCostStatus(query.costStatus);
    this.normalizeFinanceDateField(query.dateField);
  }

  private assertDebtQuery(query: ReportQuery) {
    this.orderType(query.type);
    this.orderStatus(query.status);
    this.orderPaymentStatus(query.paymentStatus);
    this.orderCostStatus(query.costStatus);
    if (query.dateField && query.dateField !== 'documentDate') throw new BadRequestException('dateField is not valid for debt reports');
  }

  private assertSupplierHistoryQuery(query: ReportQuery) {
    const allowed = new Set(['dateFrom', 'dateTo']);
    const unsupported = Object.entries(query).find(([key, value]) => value !== undefined && !allowed.has(key));
    if (unsupported) throw new BadRequestException(`${unsupported[0]} is not valid for supplier history reports`);
  }

  private dateFieldFromGroup(groupBy: string, fallback?: string) {
    if (groupBy === 'by-checkin-date') return 'startDate';
    if (groupBy === 'by-checkout-date') return 'endDate';
    if (groupBy === 'by-approved-date') return 'settledAt';
    return fallback || 'createdAt';
  }

  private normalizeDateField(field?: string): OrderDateField {
    if (!field) return 'createdAt';
    if (!ORDER_DATE_FIELDS.includes(field as OrderDateField)) throw new BadRequestException('dateField is not valid for Order reports');
    return field as OrderDateField;
  }

  private normalizeTourDateField(field?: string): TourDateField {
    if (!field) return 'createdAt';
    if (!TOUR_DATE_FIELDS.includes(field as TourDateField)) throw new BadRequestException('dateField is not valid for Tour reports');
    return field as TourDateField;
  }

  private normalizeFinanceDateField(field?: string): FinanceDateField {
    if (!field) return 'createdAt';
    if (!FINANCE_DATE_FIELDS.includes(field as FinanceDateField)) throw new BadRequestException('dateField is not valid for finance reports');
    return field as FinanceDateField;
  }

  private dateRange(field: string, from?: string, to?: string) {
    if (!from && !to) return {};
    return { [field]: { ...(from ? { gte: this.startOfDay(from) } : {}), ...(to ? { lte: this.endOfDay(to) } : {}) } };
  }

  private summary(orders: Order[]) {
    const totalRevenue = orders.reduce((sum, order) => sum + Number(order.totalRevenue), 0);
    const paidAmount = orders.reduce((sum, order) => sum + Number(order.paidAmount), 0);
    const remainingRevenue = orders.reduce((sum, order) => sum + Number(order.remainingRevenue), 0);
    const totalCost = orders.reduce((sum, order) => sum + Number(order.totalCost), 0);
    const paidCost = orders.reduce((sum, order) => sum + Number(order.paidCost), 0);
    const remainingCost = orders.reduce((sum, order) => sum + Number(order.remainingCost), 0);
    const profit = orders.reduce((sum, order) => sum + Number(order.profit), 0);
    const commission = orders.reduce((sum, order) => sum + Number(order.commission), 0);
    return {
      totalRevenue,
      paidAmount,
      remainingRevenue,
      totalCost,
      paidCost,
      remainingCost,
      profit,
      commission,
      commissionRevenue: totalRevenue,
      marginRate: totalRevenue ? (profit / totalRevenue) * 100 : 0,
    };
  }

  private tourFinanceSummary(tours: TourFinanceRow[]) {
    const totalRevenue = tours.reduce((sum, tour) => sum + this.tourRevenue(tour), 0);
    const paidAmount = tours.reduce((sum, tour) => sum + this.tourPaidAmount(tour), 0);
    const totalCost = tours.reduce((sum, tour) => sum + this.tourCost(tour), 0);
    const paidCost = tours.reduce((sum, tour) => sum + this.tourPaidCost(tour), 0);
    const remainingRevenue = Math.max(totalRevenue - paidAmount, 0);
    const remainingCost = Math.max(totalCost - paidCost, 0);
    const profit = totalRevenue - totalCost;
    return {
      totalRevenue,
      paidAmount,
      remainingRevenue,
      totalCost,
      paidCost,
      remainingCost,
      profit,
      commission: 0,
      commissionRevenue: totalRevenue,
      marginRate: totalRevenue ? (profit / totalRevenue) * 100 : 0,
    };
  }

  private tourRevenue(tour: TourFinanceRow) {
    const explicit = tour.revenues.reduce((sum, row) => sum + Number(row.amount), 0);
    if (explicit > 0) return explicit;
    return tour.services.reduce((sum, row) => sum + Number(row.salesAmount), 0);
  }

  private tourCost(tour: TourFinanceRow) {
    const explicit = tour.costs.reduce((sum, row) => {
      return sum + (this.hasValue(row.actualAmount) ? Number(row.actualAmount) : Number(row.expectedAmount));
    }, 0);
    if (tour.costs.length) return explicit;
    return tour.services.reduce((sum, row) => sum + (this.hasValue(row.confirmedAmount) ? Number(row.confirmedAmount) : Number(row.budgetAmount)), 0);
  }

  private tourPaidAmount(tour: TourFinanceRow) {
    return tour.financeReceipts
      .filter((row) => row.approvalStatus === 'APPROVED')
      .reduce((sum, row) => sum + Number(row.receiptAmount), 0);
  }

  private tourPaidCost(tour: TourFinanceRow) {
    return tour.financePayments
      .filter((row) => row.approvalStatus === 'APPROVED')
      .reduce((sum, row) => sum + Number(row.paymentAmount), 0);
  }

  private emptyRow(key: string, label: string): MetricRow {
    return { key, label, orderCount: 0, customerCount: 0, revenue: 0, paidAmount: 0, remainingRevenue: 0, cost: 0, paidCost: 0, remainingCost: 0, profit: 0, commission: 0, marginRate: 0 };
  }

  private hasValue(value: unknown) {
    return value !== undefined && value !== null;
  }

  private dateKey(date: Date | null, mode: 'day' | 'month') {
    if (!date) return { key: 'NO_DATE', label: 'Chưa có ngày' };
    const iso = date.toISOString();
    const key = mode === 'month' ? iso.slice(0, 7) : iso.slice(0, 10);
    return { key, label: key };
  }

  private textKey(value: unknown, fallback: string) {
    const label = String(value || '').trim() || fallback;
    return { key: label, label };
  }

  private nonEmpty(value: string | null | undefined) {
    return Boolean(String(value || '').trim());
  }

  private sum(rows: any[], field: string) {
    return rows.reduce((total, row) => total + Number(row[field] || 0), 0);
  }

  private normalizeGroup(groupBy: string): ReportGroupKey {
    if (REPORT_GROUPS.has(groupBy as ReportGroupKey)) return groupBy as ReportGroupKey;
    throw new BadRequestException(`Nhóm báo cáo không được hỗ trợ: ${groupBy}`);
  }

  private normalizeExportReport(report: string): ExportReportKey {
    if (EXPORT_REPORTS.has(report as ExportReportKey)) return report as ExportReportKey;
    throw new BadRequestException(`Báo cáo export không được hỗ trợ: ${report}`);
  }

  private startOfDay(value: string) {
    const date = this.reportDate(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) date.setHours(0, 0, 0, 0);
    return date;
  }

  private endOfDay(value: string) {
    const date = this.reportDate(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) date.setHours(23, 59, 59, 999);
    return date;
  }

  private reportDate(value: string) {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    const datePrefix = dateOnly || /^(\d{4})-(\d{2})-(\d{2})T/.exec(value);
    if (datePrefix) {
      const year = Number(datePrefix[1]);
      const month = Number(datePrefix[2]);
      const day = Number(datePrefix[3]);
      const utc = new Date(Date.UTC(year, month - 1, day));
      if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) {
        throw new BadRequestException('Invalid report date');
      }
      if (dateOnly) return new Date(year, month - 1, day);
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Invalid report date');
    return date;
  }

}
