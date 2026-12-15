import { serverAuthHeaders } from '../serverAuth';
import { hasPermission } from '../serverPermissions';

const apiBase = serverApiBase();

function serverApiBase() {
  const internalApiBase = process.env.SMARTTOUR_SERVER_API_URL?.trim();
  if (internalApiBase) return internalApiBase.replace(/\/+$/, '');

  const publicApiBase = (process.env.NEXT_PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
  if (process.env.NODE_ENV === 'production') return 'http://api:4000';
  return publicApiBase;
}

export type WorkspaceUser = {
  id?: string;
  username?: string;
  email?: string;
  name?: string;
  phone?: string;
  joinedAt?: string | null;
  branch?: string | null;
  department?: string | null;
  dataScope?: string;
  roles?: Array<{ code?: string; name?: string }>;
  permissions?: string[] | null;
};

export type WorkspaceSummary = {
  totalRevenue?: number;
  paidAmount?: number;
  remainingRevenue?: number;
  totalCost?: number;
  paidCost?: number;
  remainingCost?: number;
  profit?: number;
  commission?: number;
  totalOrders?: number;
  totalCustomers?: number;
  supplierDebtCount?: number;
  totalReceipt?: number;
  totalPayment?: number;
  netCashflow?: number;
  receiptCount?: number;
  paymentCount?: number;
  customerDebtBalance?: number;
  supplierDebtBalance?: number;
  issueCount?: number;
  orderCount?: number;
  byType?: MetricRow[];
  byMonth?: MetricRow[];
};

export type MetricRow = {
  key?: string;
  label?: string;
  orderCount?: number;
  customerCount?: number;
  revenue?: number;
  paidAmount?: number;
  remainingRevenue?: number;
  cost?: number;
  paidCost?: number;
  remainingCost?: number;
  profit?: number;
  commission?: number;
};

export type WorkspaceOrder = {
  id?: string;
  systemCode?: string;
  type?: string;
  tourCode?: string | null;
  name?: string;
  customerName?: string | null;
  customerPhone?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  status?: string;
  paymentStatus?: string;
  costStatus?: string;
  totalRevenue?: string | number;
  remainingRevenue?: string | number;
  totalCost?: string | number;
  remainingCost?: string | number;
  profit?: string | number;
  branch?: string | null;
  operatorOwner?: string | null;
  createdBy?: string | null;
};

export type WorkspaceReceipt = {
  id?: string;
  receiptCode?: string;
  code?: string;
  receiptName?: string;
  payerName?: string;
  customerName?: string;
  paymentDate?: string | null;
  receiptAmount?: string | number;
  amount?: string | number;
  totalAmount?: string | number;
  approvalStatus?: string;
  assignedStaff?: string;
};

export type WorkspacePayment = {
  id?: string;
  voucherCode?: string;
  code?: string;
  voucherName?: string;
  receiverName?: string;
  supplierName?: string;
  paymentDate?: string | null;
  paymentAmount?: string | number;
  amount?: string | number;
  totalAmount?: string | number;
  approvalStatus?: string;
  assignedStaff?: string;
};

export type WorkspaceDebtRow = {
  id?: string;
  name?: string;
  phone?: string;
  balance?: number;
  debitTotal?: number;
  creditTotal?: number;
};

export type WorkspaceFinance = {
  summary?: WorkspaceSummary;
  rows?: MetricRow[];
  byType?: MetricRow[];
  cashflowByMonth?: Array<{ key?: string; label?: string; receipt?: number; payment?: number; net?: number }>;
  orderRows?: WorkspaceOrder[];
  receiptRows?: WorkspaceReceipt[];
  paymentRows?: WorkspacePayment[];
  customerDebtRows?: WorkspaceDebtRow[];
  supplierDebtRows?: WorkspaceDebtRow[];
  reconciliationRows?: Array<Record<string, unknown>>;
};

export type WorkspaceOrderDashboard = {
  total?: number;
  upcoming?: number;
  running?: number;
  completed?: number;
  cancelled?: number;
  unpaid?: number;
  unpaidCost?: number;
  revenue?: number;
  cost?: number;
  profit?: number;
};

export type WorkspaceOperationDashboard = {
  upcomingDepartures?: number;
  operatingTours?: number;
  overdueTasks?: number;
  waitingSupplierConfirmations?: number;
  pendingSupplierPayments?: number;
  lowMarginTours?: number;
};

export type WorkspaceQuotationDashboard = {
  total?: number;
  totalValue?: number;
  pending?: number;
  approved?: number;
  converted?: number;
  expired?: number;
};

export type WorkspaceNotification = { id: string; kind: string; title: string; body?: string | null; link?: string | null; readAt?: string | null; createdAt: string };
export type WorkspaceAlert = { key: string; label: string; count: number; href: string; tone?: string };
export type WorkspaceNotifications = { items: WorkspaceNotification[]; unread: number; alerts: WorkspaceAlert[]; alertTotal: number };
export type WorkspaceTask = { id: string; title: string; dueDate?: string | null; status: string; source: 'operation' | 'care'; project: string; href: string };
export type WorkspaceCompany = { name?: string | null; address?: string | null; phone?: string | null; email?: string | null; website?: string | null };

type OperationTaskRow = { id: string; title: string; dueDate?: string | null; status: string; operationForm?: { booking?: { code?: string | null } | null } | null };
type CareTaskRow = { id: string; channel?: string | null; status: string; scheduledAt?: string | null; note?: string | null; customer?: { id?: string; fullName?: string | null } | null };

export type WorkspaceData = {
  user: WorkspaceUser | null;
  notifications: WorkspaceNotifications;
  tasks: WorkspaceTask[];
  company: WorkspaceCompany;
  overview: WorkspaceSummary;
  finance: WorkspaceFinance;
  orderDashboard: WorkspaceOrderDashboard;
  orders: WorkspaceOrder[];
  operations: WorkspaceOperationDashboard;
  quotations: WorkspaceQuotationDashboard;
  receipts: WorkspaceReceipt[];
  payments: WorkspacePayment[];
  errors: string[];
};

export type WorkspaceReportData = {
  summary?: WorkspaceSummary;
  rows?: MetricRow[];
};

export type WorkspaceOverviewData = {
  overview: WorkspaceSummary;
  productSales: MetricRow[];
  marketRows: MetricRow[];
  orderDashboard: WorkspaceOrderDashboard;
  orders: WorkspaceOrder[];
  operations: WorkspaceOperationDashboard;
  errors: string[];
};

const emptyOverview: WorkspaceSummary = {};
const emptyFinance: WorkspaceFinance = { summary: {}, orderRows: [], receiptRows: [], paymentRows: [], customerDebtRows: [], supplierDebtRows: [], reconciliationRows: [], cashflowByMonth: [] };
const emptyReport: WorkspaceReportData = { summary: {}, rows: [] };
const emptyOrderDashboard: WorkspaceOrderDashboard = {};
const emptyOperations: WorkspaceOperationDashboard = {};
const emptyQuotations: WorkspaceQuotationDashboard = {};
const emptyNotifications: WorkspaceNotifications = { items: [], unread: 0, alerts: [], alertTotal: 0 };

function operationTask(row: OperationTaskRow): WorkspaceTask {
  const code = row.operationForm?.booking?.code;
  return { id: `op-${row.id}`, title: row.title, dueDate: row.dueDate, status: row.status, source: 'operation', project: code ? `Điều hành ${code}` : 'Điều hành tour', href: '/operations' };
}

// Lịch chăm sóc khách: PENDING/DONE/CANCELLED, quy về trạng thái công việc chung.
function careTask(row: CareTaskRow): WorkspaceTask {
  const who = row.customer?.fullName || 'khách hàng';
  return { id: `care-${row.id}`, title: `${row.channel || 'Chăm sóc'}: ${who}`, dueDate: row.scheduledAt, status: row.status, source: 'care', project: 'Chăm sóc khách hàng', href: '/customer-care' };
}

async function responseMessage(response: Response) {
  try {
    const body = await response.clone().json();
    const message = body?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (typeof message === 'string' && message.trim()) return message;
    if (typeof body?.error === 'string' && body.error.trim()) return body.error;
  } catch {
    const text = await response.text().catch(() => '');
    if (text.trim()) return text;
  }
  return response.statusText || `HTTP ${response.status}`;
}

async function apiGet<T>(path: string, fallback: T, label: string, errors: string[], headers: HeadersInit): Promise<T> {
  try {
    const response = await fetch(`${apiBase}${path}`, { cache: 'no-store', headers });
    if (!response.ok) {
      errors.push(`${label}: ${await responseMessage(response)}`);
      return fallback;
    }
    return await response.json();
  } catch (error) {
    errors.push(`${label}: ${error instanceof Error ? error.message : 'Không rõ lỗi'}`);
    return fallback;
  }
}

export async function getWorkspaceData(): Promise<WorkspaceData> {
  const errors: string[] = [];
  const headers = await serverAuthHeaders();
  const user = await apiGet<WorkspaceUser | null>('/api/auth/me', null, 'Thong tin nguoi dung', errors, headers);
  const canViewReports = hasPermission(user, 'report.view');
  const canViewFinanceReports = canViewReports && hasPermission(user, 'finance.cashflow.view');
  const canViewDebtReports = hasPermission(user, 'finance.debt.view');
  const canViewOrders = hasPermission(user, 'order.view');
  const canViewOperations = hasPermission(user, 'operation.form.view');
  const canViewQuotations = hasPermission(user, 'quotation.view');
  const canViewReceipts = hasPermission(user, 'finance.receipt.view');
  const canViewPayments = hasPermission(user, 'finance.payment.view');
  const canViewCustomers = hasPermission(user, 'customer.view');
  const careOwner = user?.name ? encodeURIComponent(user.name) : '';
  const [overview, finance, orderDashboard, orders, operations, quotations, receiptsData, paymentsData, notifications, operationTasks, careTasks, company] = await Promise.all([
    canViewReports ? apiGet<WorkspaceSummary>('/api/reports/overview', emptyOverview, 'Tong quan van hanh', errors, headers) : emptyOverview,
    canViewFinanceReports && canViewDebtReports ? apiGet<WorkspaceFinance>('/api/reports/finance?dateField=documentDate&financeView=customer-debt', emptyFinance, 'Bao cao tai chinh', errors, headers) : emptyFinance,
    canViewOrders ? apiGet<WorkspaceOrderDashboard>('/api/order-center/dashboard', emptyOrderDashboard, 'Tong hop don hang', errors, headers) : emptyOrderDashboard,
    canViewOrders ? apiGet<WorkspaceOrder[]>('/api/order-center?compact=true&take=120', [], 'Danh sach don hang', errors, headers) : [],
    canViewOperations ? apiGet<WorkspaceOperationDashboard>('/api/operations/dashboard', emptyOperations, 'Dieu hanh tour', errors, headers) : emptyOperations,
    canViewQuotations ? apiGet<WorkspaceQuotationDashboard>('/api/quotations/dashboard', emptyQuotations, 'Bao gia', errors, headers) : emptyQuotations,
    canViewReceipts ? apiGet<{ rows?: WorkspaceReceipt[] }>('/api/finance/receipts?take=20', { rows: [] }, 'Phieu thu', errors, headers) : { rows: [] },
    canViewPayments ? apiGet<{ rows?: WorkspacePayment[] }>('/api/finance/payments?take=10', { rows: [] }, 'Phieu chi', errors, headers) : { rows: [] },
    apiGet<WorkspaceNotifications>('/api/notifications', emptyNotifications, 'Thong bao', errors, headers),
    canViewOperations ? apiGet<OperationTaskRow[]>('/api/operations/my-tasks', [], 'Cong viec dieu hanh', errors, headers) : [],
    canViewCustomers && careOwner ? apiGet<CareTaskRow[]>(`/api/customers/care-tasks?owner=${careOwner}&take=100`, [], 'Lich cham soc khach', errors, headers) : [],
    apiGet<WorkspaceCompany>('/api/public/company', {}, 'Thong tin doanh nghiep', errors, headers),
  ]);

  return {
    user,
    notifications: { ...emptyNotifications, ...notifications },
    tasks: [...operationTasks.map(operationTask), ...careTasks.map(careTask)],
    company,
    overview,
    finance,
    orderDashboard,
    orders,
    operations,
    quotations,
    receipts: receiptsData.rows || [],
    payments: paymentsData.rows || [],
    errors,
  };
}

export async function getWorkspaceOverviewData(): Promise<WorkspaceOverviewData> {
  const errors: string[] = [];
  const headers = await serverAuthHeaders();
  const user = await apiGet<WorkspaceUser | null>('/api/auth/me', null, 'Thong tin nguoi dung', errors, headers);
  const canViewReports = hasPermission(user, 'report.view');
  const canViewOrders = hasPermission(user, 'order.view');
  const canViewOperations = hasPermission(user, 'operation.form.view');
  const [overview, productReport, marketReport, orderDashboard, orders, operations] = await Promise.all([
    canViewReports ? apiGet<WorkspaceSummary>('/api/reports/overview', emptyOverview, 'Tong quan van hanh', errors, headers) : emptyOverview,
    canViewReports ? apiGet<WorkspaceReportData>('/api/reports/revenue/by-type?dateField=createdAt', emptyReport, 'Doanh so theo dong san pham', errors, headers) : emptyReport,
    canViewReports ? apiGet<WorkspaceReportData>('/api/reports/revenue/by-market?dateField=createdAt', emptyReport, 'Phan tich thi truong dia ly', errors, headers) : emptyReport,
    canViewOrders ? apiGet<WorkspaceOrderDashboard>('/api/order-center/dashboard', emptyOrderDashboard, 'Tong hop don hang', errors, headers) : emptyOrderDashboard,
    canViewOrders ? apiGet<WorkspaceOrder[]>('/api/order-center?compact=true&take=120', [], 'Danh sach don hang', errors, headers) : [],
    canViewOperations ? apiGet<WorkspaceOperationDashboard>('/api/operations/dashboard', emptyOperations, 'Dieu hanh tour', errors, headers) : emptyOperations,
  ]);
  const productSales = productReport.rows || overview.byType || [];
  return {
    overview: { ...(productReport.summary || {}), ...overview, byType: productSales },
    productSales,
    marketRows: marketReport.rows || [],
    orderDashboard,
    orders,
    operations,
    errors,
  };
}
