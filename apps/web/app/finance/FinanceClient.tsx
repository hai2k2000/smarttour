'use client';

import { AlertTriangle, CheckCircle2, MessageSquare, Trash2, Download, FileText, HandCoins, LoaderCircle, Plus, ReceiptText, RefreshCcw, Search, WalletCards, X, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { PermissionNotice, usePermissions } from '../usePermissions';
import { viStatus } from '../i18n';
import { approverLabel, FinanceApprover, useFinanceApprovers } from './financeApprovers';
import { catalogLabel, catalogOptions, type FinanceCatalogEntry, useFinanceCatalog } from './financeCatalog';

const API_URL = process.env.NEXT_PUBLIC_API_URL || '';

type Summary = { count: number; totalAmount: number; draft?: number; deposit?: number; approved?: number; pending?: number; rejected?: number };
type Receipt = { id: string; currency?: string; exchangeRate?: string | number; foreignAmount?: string | number | null; receiptCode: string; receiptName: string; receiptType: string; paymentMethod: string; paymentDate?: string; payerName?: string; payerPhone?: string; totalAmount: string; paidBefore: string; receiptAmount: string; remainingAmount: string; approvalStatus: string; approverId?: string | null; approver?: { id: string; name: string } | null; branch?: string; assignedStaff?: string; attachmentName?: string; attachmentUrl?: string; orders?: { tourCode?: string; tourName?: string; amount: string }[] };
type Payment = { id: string; currency?: string; exchangeRate?: string | number; foreignAmount?: string | number | null; voucherCode: string; voucherName?: string; voucherType: string; paymentMethod: string; paymentDate?: string; receiverName?: string; receiverPhone?: string; totalAmount: string; paymentAmount: string; remainingAmount: string; approvalStatus: string; approverId?: string | null; approver?: { id: string; name: string } | null; branch?: string; assignedStaff?: string; attachmentName?: string; attachmentUrl?: string };
type InvoiceFile = { id: string; fileName: string; fileUrl: string; fileType?: string };
type Invoice = { id: string; invoiceCode: string; invoiceNumber?: string; customerName?: string; customerPhone?: string; taxCode?: string; companyName?: string; tourCode?: string; tourName?: string; issuedDate?: string; totalBeforeTax: string; totalTax: string; totalAfterTax: string; invoiceType: string; taxAuthorityCode?: string; approvalStatus: string; files?: InvoiceFile[] };
type Cashflow = { id: string; sourceType: string; entryType: string; amount: string; paymentMethod: string; paymentDate?: string; branch?: string; department?: string; staff?: string; note?: string };
type DebtAging = { current: number; overdue1To30: number; overdue31To60: number; overdue61To90: number; overdueOver90: number; overdueTotal: number };
type DebtRow = { id: string; name: string; phone?: string; debitTotal: number; creditTotal: number; balance: number; aging: DebtAging };
type BulkRow = { id: string; code: string; amount: number };
type FinanceAction = 'save' | 'approve' | 'cancel' | 'reject' | 'import' | 'upload' | 'deleteFile' | 'adjustDebt';
type Notice = { kind: 'success' | 'error' | 'info'; text: string };
type LoadBranch = { label: string; permission: string; run: () => Promise<any>; apply: (data: any) => void };

const emptySummary: Summary = { count: 0, totalAmount: 0 };
const receiptTypes = ['DEPOSIT', 'TOUR_PAYMENT', 'CUSTOMER_DEBT', 'COLLECT_ON_BEHALF', 'SUPPLIER_FUND_REFUND', 'OTHER'];
const paymentTypes = ['SUPPLIER_PAYMENT', 'CUSTOMER_REFUND', 'COMMISSION', 'INTERNAL_EXPENSE', 'SUPPLIER_DEPOSIT', 'ADVANCE', 'OTHER'];
const methods = ['BANK_TRANSFER', 'CASH', 'CARD', 'QR', 'OFFSET', 'OTHER'];
const statuses = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];
const financeTabs = ['pending', 'receipts', 'payments', 'refunds', 'invoices', 'cashflow', 'debt'] as const;
type FinanceTab = typeof financeTabs[number];
function normalizeTab(value: string | null): FinanceTab { return financeTabs.includes(value as FinanceTab) ? value as FinanceTab : 'receipts'; }

const tabLabels: Record<FinanceTab, string> = {
  pending: 'Phiếu thu chờ',
  receipts: 'Phiếu thu',
  payments: 'Phiếu chi',
  refunds: 'Hoàn tiền khách',
  invoices: 'Hóa đơn VAT',
  cashflow: 'Dòng tiền',
  debt: 'Công nợ',
};

const actionLabels: Record<FinanceAction, string> = {
  save: 'lưu chứng từ',
  approve: 'duyệt chứng từ',
  cancel: 'hủy chứng từ',
  reject: 'từ chối chứng từ',
  import: 'nhập CSV',
  upload: 'tải tệp',
  deleteFile: 'xóa tệp',
  adjustDebt: 'điều chỉnh công nợ',
};

export default function FinanceClient() {
  const { can, canAny, permissionsReady, user } = usePermissions();
  const catalog = useFinanceCatalog();
  financeCatalogEntries = catalog.entries;
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = searchParams.get('orderId')?.trim() || '';
  const [tab, setTab] = useState<FinanceTab>('receipts');
  const [modal, setModal] = useState<null | 'receipts' | 'payments' | 'invoices'>(null);
  const [discussion, setDiscussion] = useState<null | { kind: 'receipts' | 'payments'; id: string; code: string }>(null);
  // approverId=me (from the notification bell) opens the list filtered to vouchers waiting on the signed-in user.
  const [filter, setFilter] = useState({ search: '', status: '', paymentMethod: '', from: '', to: '', approverId: searchParams.get('approverId') === 'me' ? 'me' : '' });
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [refunds, setRefunds] = useState<Payment[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [cashflow, setCashflow] = useState<Cashflow[]>([]);
  const [receiptSummary, setReceiptSummary] = useState<Summary>(emptySummary);
  const [paymentSummary, setPaymentSummary] = useState<Summary>(emptySummary);
  const [invoiceSummary, setInvoiceSummary] = useState<Summary>(emptySummary);
  const [cashSummary, setCashSummary] = useState({ totalReceipt: 0, totalPayment: 0, netCashflow: 0, byMethod: [] as { method: string; receipt: number; payment: number }[] });
  const [customerDebt, setCustomerDebt] = useState<DebtRow[]>([]);
  const [supplierDebt, setSupplierDebt] = useState<DebtRow[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    params.set('take', '100');
    Object.entries(filter).forEach(([key, value]) => value && params.set(key, value));
    if (orderId) params.set('orderId', orderId);
    return params.toString();
  }, [filter, orderId]);

  useEffect(() => { setTab(normalizeTab(searchParams.get('tab'))); }, [searchParams]);
  useEffect(() => {
    if (!permissionsReady) return;
    void load();
  }, [query, permissionsReady]);

  function openTab(nextTab: FinanceTab) {
    setTab(nextTab);
    const nextParams = new URLSearchParams();
    if (nextTab !== 'receipts') nextParams.set('tab', nextTab);
    if (orderId) nextParams.set('orderId', orderId);
    const suffix = nextParams.toString();
    router.push(suffix ? `/finance?${suffix}` : '/finance', { scroll: false });
  }

  async function load() {
    if (!permissionsReady) return;
    setLoading(true);
    const branches: LoadBranch[] = [
      { label: 'Phiếu thu', permission: 'finance.receipt.view', run: () => getJson(`/api/finance/receipts?${query}`), apply: (data: any) => { setReceipts(data.rows || []); setReceiptSummary(data.summary || emptySummary); } },
      { label: 'Phiếu chi', permission: 'finance.payment.view', run: () => getJson(`/api/finance/payments?${query}`), apply: (data: any) => { setPayments(data.rows || []); setPaymentSummary(data.summary || emptySummary); } },
      // TourKit "Danh sách hoàn tiền": customer refund vouchers (also created when a FIT hold group is cancelled).
      { label: 'Hoàn tiền khách', permission: 'finance.payment.view', run: () => getJson(`/api/finance/payments?${query}&voucherType=CUSTOMER_REFUND`), apply: (data: any) => setRefunds(data.rows || []) },
      { label: 'Hóa đơn VAT', permission: 'finance.invoice.view', run: () => getJson(`/api/finance/invoices?${query}`), apply: (data: any) => { setInvoices(data.rows || []); setInvoiceSummary(data.summary || emptySummary); } },
      { label: 'Dòng tiền', permission: 'finance.cashflow.view', run: () => getJson(`/api/finance/cashflow?${query}`), apply: (data: any) => { setCashflow(data.rows || []); setCashSummary(data.summary || { totalReceipt: 0, totalPayment: 0, netCashflow: 0, byMethod: [] }); } },
      { label: 'Công nợ khách hàng', permission: 'finance.debt.view', run: () => getJson(`/api/finance/debt/customers?${query}`), apply: (data: any) => setCustomerDebt(data.rows || []) },
      { label: 'Công nợ nhà cung cấp', permission: 'finance.debt.view', run: () => getJson(`/api/finance/debt/suppliers?${query}`), apply: (data: any) => setSupplierDebt(data.rows || []) },
    ].filter((branch) => can(branch.permission));
    const results = await Promise.allSettled(branches.map((branch) => branch.run()));
    const failed: string[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') branches[index].apply(result.value);
      else failed.push(`${branches[index].label}: ${errorText(result.reason)}`);
    });
    setLoading(false);
    if (failed.length) setNotice({ kind: 'error', text: `Không tải được ${failed.join('; ')}` });
  }

  async function createReceipt(formData: FormData) {
    const amount = number(formData.get('receiptAmount'));
    const created = await post('/api/finance/receipts', {
      receiptName: text(formData.get('receiptName')), receiptType: text(formData.get('receiptType')), paymentMethod: text(formData.get('paymentMethod')), paymentDate: text(formData.get('paymentDate')),
      payerName: text(formData.get('payerName')), payerPhone: text(formData.get('payerPhone')), payerEmail: text(formData.get('payerEmail')), reason: text(formData.get('reason')),
      tourCode: text(formData.get('tourCode')), tourName: text(formData.get('tourName')),
      totalAmount: number(formData.get('totalAmount')) || amount, paidBefore: number(formData.get('paidBefore')), receiptAmount: amount, ...currencyPayload(formData),
      branch: text(formData.get('branch')), assignedStaff: text(formData.get('assignedStaff')), approverId: text(formData.get('approverId')), orders: [{ tourCode: text(formData.get('tourCode')), tourName: text(formData.get('tourName')), amount }], createdBy: 'accounting',
    }, 'save');
    return created ? uploadFinanceFile('receipts', created.id, formData.get('attachment')) : false;
  }

  async function createPayment(formData: FormData) {
    const amount = number(formData.get('paymentAmount'));
    const created = await post('/api/finance/payments', {
      voucherName: text(formData.get('voucherName')), voucherType: text(formData.get('voucherType')), paymentMethod: text(formData.get('paymentMethod')), paymentDate: text(formData.get('paymentDate')),
      receiverName: text(formData.get('receiverName')), receiverPhone: text(formData.get('receiverPhone')), reason: text(formData.get('reason')), tourCode: text(formData.get('paymentTourCode')),
      totalAmount: number(formData.get('totalAmount')) || amount, paymentAmount: amount, ...currencyPayload(formData), bankAccountName: text(formData.get('bankAccountName')), bankAccountNumber: text(formData.get('bankAccountNumber')), bankName: text(formData.get('bankName')),
      branch: text(formData.get('branch')), assignedStaff: text(formData.get('assignedStaff')), approverId: text(formData.get('approverId')), createdBy: 'accounting',
    }, 'save');
    return created ? uploadFinanceFile('payments', created.id, formData.get('attachment')) : false;
  }

  async function createInvoice(formData: FormData) {
    const created = await post('/api/finance/invoices', {
      customerName: text(formData.get('customerName')), customerPhone: text(formData.get('customerPhone')), customerEmail: text(formData.get('customerEmail')),
      taxCode: text(formData.get('taxCode')), companyName: text(formData.get('companyName')), companyAddress: text(formData.get('companyAddress')), invoiceType: text(formData.get('invoiceType')), issuedDate: text(formData.get('issuedDate')),
      tourCode: text(formData.get('tourCode')), tourName: text(formData.get('tourName')), note: text(formData.get('note')),
      items: [{ itemName: text(formData.get('itemName')) || 'Dịch vụ du lịch', unit: text(formData.get('unit')) || 'gói', quantity: number(formData.get('quantity')) || 1, unitPrice: number(formData.get('unitPrice')), taxRate: number(formData.get('taxRate')) }], createdBy: 'accounting',
    }, 'save');
    return created ? uploadInvoiceFiles(created.id, formData.getAll('attachments')) : false;
  }

  async function post(path: string, payload: unknown, actionType: FinanceAction = 'save') {
    const actionKey = `${actionType}:${path}`;
    setBusyAction(actionKey);
    setNotice(null);
    try {
      const response = await fetch(`${API_URL}${path}`, { method: 'POST', credentials: 'include', headers: authHeaders(), body: JSON.stringify(payload) });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        setNotice({ kind: 'error', text: `Không thể ${actionLabels[actionType]}: ${apiMessage(data, response)}` });
        return false as const;
      }
      const data = await response.json().catch(() => ({}));
      const successText: Record<FinanceAction, string> = {
        save: 'Đã lưu chứng từ tài chính', approve: 'Đã duyệt chứng từ', cancel: 'Đã hủy chứng từ', reject: 'Đã từ chối chứng từ',
        import: 'Đã nhập dữ liệu', upload: 'Đã tải file', deleteFile: 'Đã xóa file', adjustDebt: 'Đã ghi điều chỉnh công nợ',
      };
      setNotice({ kind: 'success', text: successText[actionType] });
      await load();
      return data;
    } catch (error) {
      setNotice({ kind: 'error', text: `Không thể ${actionLabels[actionType]}: ${errorText(error)}` });
      return false as const;
    } finally {
      setBusyAction(null);
    }
  }

  async function uploadFinanceFile(kind: 'receipts' | 'payments', id: string, entry: FormDataEntryValue | null) {
    if (!(entry instanceof File) || !entry.size) return true;
    const body = new FormData();
    body.append('file', entry);
    const response = await fetch(`${API_URL}/api/finance/${kind}/${id}/file`, { method: 'POST', credentials: 'include', headers: authHeaders(false), body });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setNotice({ kind: 'error', text: `Đã lưu chứng từ nhưng tải file "${entry.name}" thất bại: ${apiMessage(data, response)}` });
      return false;
    }
    setNotice({ kind: 'success', text: 'Đã lưu chứng từ và tệp đính kèm' });
    await load();
    return true;
  }

  async function uploadInvoiceFiles(id: string, entries: ArrayLike<FormDataEntryValue> | null) {
    const files = entries ? Array.from(entries).filter((entry): entry is File => entry instanceof File && entry.size > 0) : [];
    const uploaded: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
      const body = new FormData();
      body.append('file', file);
      const response = await fetch(`${API_URL}/api/finance/invoices/${id}/files`, { method: 'POST', credentials: 'include', headers: authHeaders(false), body });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        failed.push(`${file.name} (${apiMessage(data, response)})`);
      } else {
        uploaded.push(file.name);
      }
    }
    if (failed.length) {
      setNotice({ kind: 'error', text: `Đã tải ${uploaded.length}/${files.length} tệp hóa đơn. Tệp lỗi: ${failed.join('; ')}` });
    } else {
      setNotice({ kind: 'success', text: files.length ? `Đã tải đủ ${uploaded.length} tệp hóa đơn` : 'Đã lưu hóa đơn' });
    }
    await load();
    return failed.length === 0;
  }

  async function deleteInvoiceFile(id: string, fileId: string) {
    const response = await fetch(`${API_URL}/api/finance/invoices/${id}/files/${fileId}`, { method: 'DELETE', credentials: 'include', headers: authHeaders(false) });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      setNotice({ kind: 'error', text: `Không thể xóa tệp hóa đơn: ${apiMessage(data, response)}` });
      return;
    }
    setNotice({ kind: 'success', text: 'Đã xóa tệp hóa đơn' });
    await load();
  }

  async function importCsv(kind: 'receipts' | 'payments', files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setNotice({ kind: 'error', text: 'Chỉ hỗ trợ file CSV cho chức năng nhập dữ liệu' });
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setNotice({ kind: 'error', text: 'File CSV không được vượt quá 5 MB' });
      return;
    }
    const body = new FormData();
    body.append('file', file);
    const response = await fetch(`${API_URL}/api/finance/${kind}/import`, { method: 'POST', credentials: 'include', headers: authHeaders(false), body });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      setNotice({ kind: 'error', text: `Không thể nhập CSV ${kind === 'receipts' ? 'phiếu thu' : 'phiếu chi'}: ${apiMessage(data, response)}` });
      return;
    }
    const imported = Number(data.imported || data.success || data.successCount || 0);
    const failed = Number(data.failed || data.fail || data.failedCount || data.errors?.length || 0);
    setNotice({ kind: failed > 0 ? 'error' : 'success', text: failed > 0 ? `Đã nhập ${imported} dòng; ${failed} dòng lỗi` : `Đã nhập thành công ${imported} dòng CSV` });
    await load();
  }

  async function adjustDebt(kind: 'customers' | 'suppliers', formData: FormData) {
    const partyId = text(formData.get('partyId'));
    const direction = text(formData.get('direction'));
    const amount = number(formData.get('amount'));
    const description = text(formData.get('description'));
    if (!partyId) {
      setNotice({ kind: 'error', text: `Cần chọn ${kind === 'customers' ? 'khách hàng' : 'nhà cung cấp'} cần điều chỉnh` });
      return false;
    }
    if (!['INCREASE', 'DECREASE'].includes(direction)) {
      setNotice({ kind: 'error', text: 'Chọn loại điều chỉnh công nợ hợp lệ' });
      return false;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setNotice({ kind: 'error', text: 'Số tiền điều chỉnh phải lớn hơn 0' });
      return false;
    }
    if (!description) {
      setNotice({ kind: 'error', text: 'Nhập ghi chú điều chỉnh để dễ truy vết công nợ' });
      return false;
    }
    return Boolean(await post(`/api/finance/debt/${kind}/${partyId}/adjustments`, {
      direction,
      amount,
      dueDate: text(formData.get('dueDate')),
      description,
      actor: 'accounting',
    }, 'adjustDebt'));
  }

  async function action(kind: 'receipts' | 'payments' | 'invoices', id: string, actionName: 'approve' | 'reject' | 'cancel') {
    await post(`/api/finance/${kind}/${id}/${actionName}`, { actor: 'accounting' }, actionName);
  }
  // Bulk approval (TourKit: "Duyệt hàng loạt"): every voucher still goes through its own approval call, so one bad voucher never blocks the rest.
  async function bulkApprove(kind: 'receipts' | 'payments', rows: Array<{ id: string; code: string; amount: number }>) {
    if (!rows.length) return;
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    if (!window.confirm(`Duyệt ${rows.length} ${kind === 'receipts' ? 'phiếu thu' : 'phiếu chi'} đang hiển thị, tổng ${money(total)} đ?`)) return;
    setBusyAction(`approve:bulk:${kind}`);
    setNotice(null);
    const failed: string[] = [];
    let done = 0;
    try {
      for (const row of rows) {
        try {
          const response = await fetch(`${API_URL}/api/finance/${kind}/${row.id}/approve`, { method: 'POST', credentials: 'include', headers: authHeaders(), body: JSON.stringify({ actor: 'accounting' }) });
          if (response.ok) done += 1;
          else failed.push(`${row.code}: ${apiMessage(await response.json().catch(() => ({})), response)}`);
        } catch (error) {
          failed.push(`${row.code}: ${errorText(error)}`);
        }
      }
      setNotice(failed.length
        ? { kind: 'error', text: `Đã duyệt ${done}/${rows.length} phiếu. Chưa duyệt được: ${failed.slice(0, 5).join('; ')}${failed.length > 5 ? ` và ${failed.length - 5} phiếu khác` : ''}` }
        : { kind: 'success', text: `Đã duyệt ${done} phiếu.` });
      await load();
    } finally {
      setBusyAction(null);
    }
  }
  function exportUrl(kind: 'receipts' | 'payments' | 'invoices' | 'cashflow') { return `${API_URL}/api/finance/${kind}/export?${query}`; }
  const pendingReceipts = receipts.filter((row) => row.approvalStatus === 'PENDING');
  const receiptApprovers = useFinanceApprovers('receipts', permissionsReady && can('finance.receipt.create'));
  const paymentApprovers = useFinanceApprovers('payments', permissionsReady && can('finance.payment.create'));
  // A voucher with a named approver can only be approved or rejected by that person (or a full admin).
  const mayApprove = (approverId?: string | null) => !approverId || approverId === user?.id || can('*');
  const exportKind = tab === 'pending' || tab === 'receipts' ? 'receipts' : tab === 'payments' || tab === 'refunds' ? 'payments' : tab === 'invoices' ? 'invoices' : tab === 'cashflow' ? 'cashflow' : null;
  const exportPermission = exportKind ? `finance.${exportKind === 'cashflow' ? 'cashflow' : exportKind.slice(0, -1)}.export` : null;

  return (
    <section className="workspace financePage">
      <header className="pageHeader">
        <div><p className="eyebrow">Tài chính / Kế toán</p><h1>Thu, chi, hóa đơn và dòng tiền</h1></div>
        <div className="pageHeaderActions">
          <button className="secondaryButton iconTextButton" disabled={loading} onClick={load}>{loading ? <LoaderCircle className="spinIcon" size={16} /> : <RefreshCcw size={16} />} {loading ? 'Đang tải' : 'Tải lại'}</button>
          {exportKind && exportPermission && can(exportPermission) ? <a className="secondaryButton iconTextButton" href={exportUrl(exportKind)}><Download size={16} /> Xuất CSV</a> : null}
        </div>
      </header>
      {notice ? <div className={`financeNotice financeNotice-${notice.kind}`} role={notice.kind === 'error' ? 'alert' : 'status'}>{notice.kind === 'error' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}<span>{notice.text}</span><button type="button" className="iconButton" onClick={() => setNotice(null)} aria-label="Đóng thông báo"><X size={14} /></button></div> : null}
      {loading ? <div className="loadingBar" aria-label="Đang tải dữ liệu tài chính" /> : null}

      <section className="metrics financeMetrics">
        <Metric label="Chứng từ thu" value={receiptSummary.count} /><Metric label="Tổng tiền thu" value={money(receiptSummary.totalAmount)} /><Metric label="Chứng từ chi" value={paymentSummary.count} />
        <Metric label="Tổng tiền chi" value={money(paymentSummary.totalAmount)} /><Metric label="Hóa đơn VAT" value={invoiceSummary.count} /><Metric label="Dòng tiền ròng" value={money(cashSummary.netCashflow)} />
      </section>
      <PermissionNotice allowed={canAny(['finance.receipt.view', 'finance.payment.view', 'finance.invoice.view', 'finance.cashflow.view', 'finance.debt.view'])} label="xem tài chính kế toán" />

      <section className="panel financeFilters">
        <label><span className="financeFilterLabel"><Search size={15} /> Tìm kiếm</span><input value={filter.search} onChange={(event) => setFilter({ ...filter, search: event.target.value })} placeholder="Tên, số điện thoại, email, mã chứng từ, mã tour" /></label>
        <label>Trạng thái<select value={filter.status} onChange={(event) => setFilter({ ...filter, status: event.target.value })}><option value="">Tất cả</option>{statuses.map((status) => <option key={status} value={status}>{viStatus(status)}</option>)}</select></label>
        <label>Phương thức thanh toán<select value={filter.paymentMethod} onChange={(event) => setFilter({ ...filter, paymentMethod: event.target.value })}><option value="">Tất cả</option>{catalogOptions(financeCatalogEntries.map((entry) => ({ ...entry, active: true })), 'PAYMENT_METHOD', methods).map((method) => <option key={method.code} value={method.code}>{method.label}</option>)}</select></label>
        <label>Từ ngày<input type="date" value={filter.from} onChange={(event) => setFilter({ ...filter, from: event.target.value })} /></label>
        <label>Đến ngày<input type="date" value={filter.to} onChange={(event) => setFilter({ ...filter, to: event.target.value })} /></label>
        <label>Người duyệt<select value={filter.approverId} onChange={(event) => setFilter({ ...filter, approverId: event.target.value })}><option value="">Tất cả</option><option value="me">Chờ tôi duyệt</option></select></label>
      </section>

      <div className="moduleTabs financeTabs">
        {[
          ['pending', tabLabels.pending, ReceiptText], ['receipts', tabLabels.receipts, ReceiptText], ['payments', tabLabels.payments, HandCoins], ['refunds', tabLabels.refunds, HandCoins], ['invoices', tabLabels.invoices, FileText], ['cashflow', tabLabels.cashflow, WalletCards],
          ['debt', tabLabels.debt, WalletCards],
        ].map(([key, label, Icon]) => { const tabKey = key as FinanceTab; const TabIcon = Icon as typeof ReceiptText; return <button key={tabKey} type="button" className={tab === tabKey ? 'active' : ''} onClick={() => openTab(tabKey)}><TabIcon size={16} /> {label as string}</button>; })}
      </div>

      {tab === 'pending' ? <ReceiptsTab title="Phiếu thu chờ duyệt" onDiscuss={(id, code) => setDiscussion({ kind: 'receipts', id, code })} rows={pendingReceipts} onCreateClick={() => setModal('receipts')} onImportFile={(files) => importCsv('receipts', files)} onAction={(id, type) => action('receipts', id, type)} onBulkApprove={(rows) => bulkApprove('receipts', rows)} can={can} busyAction={busyAction} mayApprove={mayApprove} /> : null}
      {tab === 'receipts' ? <ReceiptsTab title="Danh sách phiếu thu" onDiscuss={(id, code) => setDiscussion({ kind: 'receipts', id, code })} rows={receipts} onCreateClick={() => setModal('receipts')} onImportFile={(files) => importCsv('receipts', files)} onAction={(id, type) => action('receipts', id, type)} onBulkApprove={(rows) => bulkApprove('receipts', rows)} can={can} busyAction={busyAction} mayApprove={mayApprove} /> : null}
      {tab === 'payments' ? <PaymentsTab onDiscuss={(id, code) => setDiscussion({ kind: 'payments', id, code })} rows={payments} onCreateClick={() => setModal('payments')} onImportFile={(files) => importCsv('payments', files)} onAction={(id, type) => action('payments', id, type)} onBulkApprove={(rows) => bulkApprove('payments', rows)} can={can} busyAction={busyAction} mayApprove={mayApprove} /> : null}
      {tab === 'refunds' ? <RefundSummary rows={refunds} /> : null}
      {tab === 'refunds' ? <PaymentsTab onDiscuss={(id, code) => setDiscussion({ kind: 'payments', id, code })} rows={refunds} title="Danh sách hoàn tiền khách" onCreateClick={() => setModal('payments')} onImportFile={(files) => importCsv('payments', files)} onAction={(id, type) => action('payments', id, type)} onBulkApprove={(rows) => bulkApprove('payments', rows)} can={can} busyAction={busyAction} mayApprove={mayApprove} /> : null}
      {tab === 'invoices' ? <InvoicesTab rows={invoices} onCreateClick={() => setModal('invoices')} onAction={(id, type) => action('invoices', id, type)} onUploadFiles={uploadInvoiceFiles} onDeleteFile={deleteInvoiceFile} can={can} busyAction={busyAction} /> : null}
      {tab === 'cashflow' ? <CashflowTab rows={cashflow} summary={cashSummary} /> : null}
      {tab === 'debt' ? <DebtTab customerDebt={customerDebt} supplierDebt={supplierDebt} onAdjust={adjustDebt} can={can} /> : null}

      {discussion ? <VoucherDiscussion kind={discussion.kind} id={discussion.id} code={discussion.code} onClose={() => setDiscussion(null)} /> : null}
      {modal === 'receipts' ? <FinanceModal title="Tạo phiếu thu" onClose={() => setModal(null)}><ReceiptForm can={can} approvers={receiptApprovers} onCreate={createReceipt} onClose={() => setModal(null)} /></FinanceModal> : null}
      {modal === 'payments' ? <FinanceModal title="Tạo phiếu chi" onClose={() => setModal(null)}><PaymentForm can={can} approvers={paymentApprovers} onCreate={createPayment} onClose={() => setModal(null)} /></FinanceModal> : null}
      {modal === 'invoices' ? <FinanceModal title="Tạo hóa đơn VAT" onClose={() => setModal(null)}><InvoiceForm can={can} onCreate={createInvoice} onClose={() => setModal(null)} /></FinanceModal> : null}
    </section>
  );
}

function ReceiptsTab({ onDiscuss, title, rows, onCreateClick, onImportFile, onAction, onBulkApprove, can, busyAction, mayApprove }: { onDiscuss?: (id: string, code: string) => void; onBulkApprove: (rows: BulkRow[]) => void; mayApprove: (approverId?: string | null) => boolean; title: string; rows: Receipt[]; onCreateClick: () => void; onImportFile: (files: FileList | null) => void; onAction: (id: string, action: 'approve' | 'reject' | 'cancel') => void; can: (permission: string) => boolean; busyAction: string | null }) {
  const approvable: BulkRow[] = can('finance.receipt.approve') ? rows.filter((row) => canRunAction(row.approvalStatus, 'approve') && mayApprove(row.approverId)).map((row) => ({ id: row.id, code: row.receiptCode, amount: Number(row.receiptAmount) })) : [];
  return <FinanceTable title={title} count={rows.length} action={<div className="sectionActions"><button type="button" className="secondaryButton" disabled={!approvable.length || Boolean(busyAction)} title="Duyệt mọi phiếu chờ duyệt đang hiển thị theo bộ lọc" onClick={() => onBulkApprove(approvable)}><CheckCircle2 size={14} /> Duyệt hàng loạt ({approvable.length})</button><label className="secondaryButton financeFilePicker"><Download size={14} /> Nhập CSV<input hidden type="file" accept=".csv,text/csv" disabled={!can('finance.receipt.import')} onChange={(event) => { onImportFile(event.currentTarget.files); event.currentTarget.value = ''; }} /></label><button type="button" disabled={!can('finance.receipt.create')} onClick={onCreateClick}><Plus size={16} /> Tạo phiếu thu</button></div>}><thead><tr><th>Tên phiếu thu</th><th>Người nộp</th><th>Tour</th><th>Ngày thanh toán</th><th>Loại phiếu</th><th>Số tiền</th><th>Còn phải thu</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><strong>{primaryReceiptName(row)}</strong>{secondaryReceiptCode(row) ? <span>{secondaryReceiptCode(row)}</span> : null}{row.attachmentUrl ? <a href={`${API_URL}${row.attachmentUrl}`} target="_blank" rel="noreferrer">{row.attachmentName || 'Tải file'}</a> : null}</td><td>{row.payerName || '-'}<span>{row.payerPhone || ''}</span></td><td>{row.orders?.[0]?.tourCode || '-'}<span>{row.orders?.[0]?.tourName || ''}</span></td><td>{date(row.paymentDate)}</td><td>{financeLabel(row.receiptType)}</td><td>{money(Number(row.receiptAmount))}<ForeignAmountNote row={row} /></td><td>{money(Number(row.remainingAmount))}</td><td><StatusPill status={row.approvalStatus} />{row.approver ? <span>Duyệt: {row.approver.name}</span> : null}</td><td><RowActions disabled={!can('finance.receipt.approve') || !mayApprove(row.approverId)} busy={Boolean(busyAction)} status={row.approvalStatus} code={row.receiptCode} onAction={(type) => onAction(row.id, type)} onDiscuss={onDiscuss ? () => onDiscuss(row.id, row.receiptCode) : undefined} /></td></tr>)}{rows.length === 0 ? <tr><td colSpan={9} className="tableEmptyState">Không có phiếu thu nào.</td></tr> : null}</tbody></FinanceTable>;
}

function PaymentsTab({ onDiscuss, rows, title = 'Danh sách phiếu chi', onCreateClick, onImportFile, onAction, onBulkApprove, can, busyAction, mayApprove }: { onDiscuss?: (id: string, code: string) => void; onBulkApprove: (rows: BulkRow[]) => void; mayApprove: (approverId?: string | null) => boolean; rows: Payment[]; title?: string; onCreateClick: () => void; onImportFile: (files: FileList | null) => void; onAction: (id: string, action: 'approve' | 'reject' | 'cancel') => void; can: (permission: string) => boolean; busyAction: string | null }) {
  const approvable: BulkRow[] = can('finance.payment.approve') ? rows.filter((row) => canRunAction(row.approvalStatus, 'approve') && mayApprove(row.approverId)).map((row) => ({ id: row.id, code: row.voucherCode, amount: Number(row.paymentAmount) })) : [];
  return <FinanceTable title={title} count={rows.length} action={<div className="sectionActions"><button type="button" className="secondaryButton" disabled={!approvable.length || Boolean(busyAction)} title="Duyệt mọi phiếu chờ duyệt đang hiển thị theo bộ lọc" onClick={() => onBulkApprove(approvable)}><CheckCircle2 size={14} /> Duyệt hàng loạt ({approvable.length})</button><label className="secondaryButton financeFilePicker"><Download size={14} /> Nhập CSV<input hidden type="file" accept=".csv,text/csv" disabled={!can('finance.payment.import')} onChange={(event) => { onImportFile(event.currentTarget.files); event.currentTarget.value = ''; }} /></label><button type="button" disabled={!can('finance.payment.create')} onClick={onCreateClick}><Plus size={16} /> Tạo phiếu chi</button></div>}><thead><tr><th>Tên phiếu chi</th><th>Người nhận</th><th>Ngày thanh toán</th><th>Loại phiếu</th><th>Số tiền</th><th>Còn phải chi</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><strong>{primaryPaymentName(row)}</strong>{secondaryPaymentCode(row) ? <span>{secondaryPaymentCode(row)}</span> : null}{row.attachmentUrl ? <a href={`${API_URL}${row.attachmentUrl}`} target="_blank" rel="noreferrer">{row.attachmentName || 'Tải file'}</a> : null}</td><td>{row.receiverName || '-'}<span>{row.receiverPhone || ''}</span></td><td>{date(row.paymentDate)}</td><td>{financeLabel(row.voucherType)}</td><td>{money(Number(row.paymentAmount))}<ForeignAmountNote row={row} /></td><td>{money(Number(row.remainingAmount))}</td><td><StatusPill status={row.approvalStatus} />{row.approver ? <span>Duyệt: {row.approver.name}</span> : null}</td><td><RowActions disabled={!can('finance.payment.approve') || !mayApprove(row.approverId)} busy={Boolean(busyAction)} status={row.approvalStatus} code={row.voucherCode} onAction={(type) => onAction(row.id, type)} onDiscuss={onDiscuss ? () => onDiscuss(row.id, row.voucherCode) : undefined} /></td></tr>)}{rows.length === 0 ? <tr><td colSpan={8} className="tableEmptyState">Không có phiếu chi nào.</td></tr> : null}</tbody></FinanceTable>;
}

function InvoicesTab({ rows, onCreateClick, onAction, onUploadFiles, onDeleteFile, can, busyAction }: { rows: Invoice[]; onCreateClick: () => void; onAction: (id: string, action: 'approve' | 'reject' | 'cancel') => void; onUploadFiles: (id: string, files: FileList | null) => Promise<boolean>; onDeleteFile: (id: string, fileId: string) => Promise<void>; can: (permission: string) => boolean; busyAction: string | null }) {
  return <FinanceTable title="Danh sách hóa đơn VAT" count={rows.length} action={<button type="button" disabled={!can('finance.invoice.create')} onClick={onCreateClick}><Plus size={16} /> Tạo hóa đơn VAT</button>}><thead><tr><th>Tên hóa đơn và tài liệu</th><th>Khách hàng</th><th>Mã số thuế / Đơn vị</th><th>Tour</th><th>Ngày xuất</th><th>Giá trị sau thuế</th><th>Tiền VAT</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td><strong>{primaryInvoiceName(row)}</strong>{secondaryInvoiceCode(row) ? <span>{secondaryInvoiceCode(row)}</span> : null}<div className="financeInvoiceFiles">{row.files?.map((file) => <span key={file.id}><a href={`${API_URL}${file.fileUrl}`} target="_blank" rel="noreferrer">{file.fileName}</a><button type="button" className="iconButton" disabled={!can('finance.invoice.update')} onClick={() => { if (window.confirm(`Xóa tệp hóa đơn "${file.fileName}"?`)) void onDeleteFile(row.id, file.id); }} aria-label={`Xóa ${file.fileName}`} title="Xóa tệp"><X size={13} /></button></span>)}<label className="secondaryButton financeFilePicker"><Plus size={13} /> Thêm file<input hidden type="file" multiple disabled={!can('finance.invoice.update')} onChange={(event) => { void onUploadFiles(row.id, event.currentTarget.files); event.currentTarget.value = ''; }} /></label></div></td><td>{row.customerName || '-'}<span>{row.customerPhone || ''}</span></td><td>{row.taxCode || '-'}<span>{row.companyName || ''}</span></td><td>{row.tourCode || '-'}<span>{row.tourName || ''}</span></td><td>{date(row.issuedDate)}</td><td>{money(Number(row.totalAfterTax))}</td><td>{money(Number(row.totalTax))}</td><td><StatusPill status={row.approvalStatus} /></td><td><RowActions disabled={!can('finance.invoice.approve')} busy={Boolean(busyAction)} status={row.approvalStatus} code={row.invoiceCode} onAction={(type) => onAction(row.id, type)} /></td></tr>)}{rows.length === 0 ? <tr><td colSpan={9} className="tableEmptyState">Không có hóa đơn VAT nào.</td></tr> : null}</tbody></FinanceTable>;
}

function ReceiptForm({ onCreate, onClose, can, approvers }: { onCreate: (formData: FormData) => Promise<boolean>; onClose: () => void; can: (permission: string) => boolean; approvers: FinanceApprover[] }) {
  return <form action={async (formData) => { if (await onCreate(formData)) onClose(); }} className="modalFormStack"><fieldset><legend>Thông tin phiếu thu</legend><div className="formGrid modalFormGrid"><label>Tên phiếu thu<input name="receiptName" required placeholder="Thu tiền tour" /></label><label>Loại phiếu thu<select name="receiptType" defaultValue="TOUR_PAYMENT">{catalogOptions(financeCatalogEntries, 'RECEIPT_TYPE', receiptTypes).map((type) => <option key={type.code} value={type.code}>{type.label}</option>)}</select></label><label>Phương thức thanh toán<select name="paymentMethod" defaultValue="BANK_TRANSFER">{catalogOptions(financeCatalogEntries, 'PAYMENT_METHOD', methods).map((method) => <option key={method.code} value={method.code}>{method.label}</option>)}</select></label><label>Ngày thanh toán<input name="paymentDate" type="date" /></label></div></fieldset><fieldset><legend>Người nộp và tour</legend><div className="formGrid modalFormGrid"><label>Người nộp<input name="payerName" /></label><label>Số điện thoại<input name="payerPhone" /></label><label>Email<input name="payerEmail" type="email" /></label><label>Mã tour<input name="tourCode" /></label><label className="span2">Tên tour<input name="tourName" /></label></div></fieldset><fieldset><legend>Số tiền và phụ trách</legend><div className="formGrid modalFormGrid"><label>Tổng tiền<input name="totalAmount" type="number" min={0} defaultValue={0} /></label><label>Đã thu trước<input name="paidBefore" type="number" min={0} defaultValue={0} /></label><ForeignAmountFields amountName="receiptAmount" label="Số tiền thu" /><label>Chi nhánh<input name="branch" /></label><label>Nhân viên phụ trách<input name="assignedStaff" /></label><label>Người duyệt<select name="approverId" defaultValue=""><option value="">Ai có quyền duyệt cũng được</option>{approvers.map((approver) => <option key={approver.id} value={approver.id}>{approverLabel(approver)}</option>)}</select></label><label>Tệp đính kèm<input name="attachment" type="file" /></label></div></fieldset><fieldset><legend>Diễn giải</legend><label>Lý do thu<textarea name="reason" rows={3} /></label></fieldset><div className="modalActions"><button type="button" className="secondaryButton" onClick={() => { if (window.confirm('Hủy nhập liệu? Dữ liệu chưa lưu sẽ bị mất.')) onClose(); }}>Hủy</button><button type="submit" disabled={!can('finance.receipt.create')}>Tạo phiếu thu</button></div></form>;
}

function PaymentForm({ onCreate, onClose, can, approvers }: { onCreate: (formData: FormData) => Promise<boolean>; onClose: () => void; can: (permission: string) => boolean; approvers: FinanceApprover[] }) {
  return <form action={async (formData) => { if (await onCreate(formData)) onClose(); }} className="modalFormStack"><fieldset><legend>Thông tin phiếu chi</legend><div className="formGrid modalFormGrid"><label>Tên phiếu chi<input name="voucherName" required placeholder="Chi thanh toán nhà cung cấp" /></label><label>Loại phiếu chi<select name="voucherType" defaultValue="OTHER">{catalogOptions(financeCatalogEntries, 'PAYMENT_TYPE', paymentTypes).map((type) => <option key={type.code} value={type.code}>{type.label}</option>)}</select></label><label>Phương thức thanh toán<select name="paymentMethod" defaultValue="BANK_TRANSFER">{catalogOptions(financeCatalogEntries, 'PAYMENT_METHOD', methods).map((method) => <option key={method.code} value={method.code}>{method.label}</option>)}</select></label><label>Ngày thanh toán<input name="paymentDate" type="date" /></label></div></fieldset><fieldset><legend>Người nhận</legend><div className="formGrid modalFormGrid"><label>Người nhận<input name="receiverName" /></label><label>Số điện thoại<input name="receiverPhone" /></label><label>Mã tour<input name="paymentTourCode" /></label><label>Tổng tiền<input name="totalAmount" type="number" min={0} defaultValue={0} /></label><ForeignAmountFields amountName="paymentAmount" label="Số tiền chi" /></div></fieldset><fieldset><legend>Thông tin chuyển khoản</legend><div className="formGrid modalFormGrid"><label>Tên tài khoản<input name="bankAccountName" /></label><label>Số tài khoản<input name="bankAccountNumber" /></label><label>Ngân hàng<input name="bankName" /></label><label>Chi nhánh<input name="branch" /></label><label>Nhân viên phụ trách<input name="assignedStaff" /></label><label>Người duyệt<select name="approverId" defaultValue=""><option value="">Ai có quyền duyệt cũng được</option>{approvers.map((approver) => <option key={approver.id} value={approver.id}>{approverLabel(approver)}</option>)}</select></label><label>Tệp đính kèm<input name="attachment" type="file" /></label></div></fieldset><fieldset><legend>Diễn giải</legend><label>Lý do chi<textarea name="reason" rows={3} /></label></fieldset><div className="modalActions"><button type="button" className="secondaryButton" onClick={() => { if (window.confirm('Hủy nhập liệu? Dữ liệu chưa lưu sẽ bị mất.')) onClose(); }}>Hủy</button><button type="submit" disabled={!can('finance.payment.create')}>Tạo phiếu chi</button></div></form>;
}

function InvoiceForm({ onCreate, onClose, can }: { onCreate: (formData: FormData) => Promise<boolean>; onClose: () => void; can: (permission: string) => boolean }) {
  return <form action={async (formData) => { if (await onCreate(formData)) onClose(); }} className="modalFormStack"><fieldset><legend>Khách hàng và thông tin thuế</legend><div className="formGrid modalFormGrid"><label>Tên khách hàng<input name="customerName" required /></label><label>Số điện thoại<input name="customerPhone" /></label><label>Email<input name="customerEmail" type="email" /></label><label>Mã số thuế<input name="taxCode" /></label><label>Tên đơn vị<input name="companyName" /></label><label>Địa chỉ<input name="companyAddress" /></label></div></fieldset><fieldset><legend>Thông tin hóa đơn</legend><div className="formGrid modalFormGrid"><label>Loại hóa đơn<select name="invoiceType" defaultValue="VAT"><option value="VAT">Hóa đơn VAT</option><option value="NO_VAT">Không VAT</option><option value="ADJUSTMENT">Điều chỉnh</option><option value="REPLACEMENT">Thay thế</option></select></label><label>Ngày xuất<input name="issuedDate" type="date" /></label><label>Mã tour<input name="tourCode" /></label><label>Tên tour<input name="tourName" /></label></div></fieldset><fieldset><legend>Dòng dịch vụ</legend><div className="formGrid modalFormGrid"><label>Dịch vụ<input name="itemName" required defaultValue="Dịch vụ du lịch" /></label><label>Đơn vị tính<input name="unit" defaultValue="gói" /></label><label>Số lượng<input name="quantity" type="number" min={1} required defaultValue={1} /></label><label>Đơn giá<input name="unitPrice" type="number" min={1} required defaultValue={0} /></label><label>Thuế VAT (%)<select name="taxRate" defaultValue="10"><option>0</option><option>5</option><option>8</option><option>10</option></select></label></div></fieldset><fieldset><legend>Tệp và ghi chú</legend><div className="formGrid modalFormGrid"><label className="span2">Tài liệu hóa đơn<input name="attachments" type="file" multiple /></label><label className="span2">Ghi chú<textarea name="note" rows={3} /></label></div></fieldset><div className="modalActions"><button type="button" className="secondaryButton" onClick={() => { if (window.confirm('Hủy nhập liệu? Dữ liệu chưa lưu sẽ bị mất.')) onClose(); }}>Hủy</button><button type="submit" disabled={!can('finance.invoice.create')}>Tạo hóa đơn VAT</button></div></form>;
}

function CashflowTab({ rows, summary }: { rows: Cashflow[]; summary: { totalReceipt: number; totalPayment: number; netCashflow: number; byMethod: { method: string; receipt: number; payment: number }[] } }) {
  return <section className="cashflowStack"><aside className="panel financeSide"><h2>Tổng hợp dòng tiền</h2><div className="summaryRows"><div><span>Tổng thu</span><strong>{money(summary.totalReceipt)}</strong></div><div><span>Tổng chi</span><strong>{money(summary.totalPayment)}</strong></div><div><span>Dòng tiền ròng</span><strong>{money(summary.netCashflow)}</strong></div></div><h2>Theo phương thức thanh toán</h2><div className="summaryRows">{summary.byMethod.map((row) => <div key={row.method}><span>{financeLabel(row.method)}</span><strong>{money(row.receipt - row.payment)}</strong></div>)}</div></aside><FinanceTable title="Dòng tiền đã duyệt" count={rows.length}><thead><tr><th>Nguồn chứng từ</th><th>Loại dòng tiền</th><th>Ngày thanh toán</th><th>Phương thức</th><th>Số tiền</th><th>Chi nhánh</th><th>Nhân viên phụ trách</th><th>Ghi chú</th></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{financeLabel(row.sourceType)}</td><td><StatusPill status={row.entryType} /></td><td>{date(row.paymentDate)}</td><td>{financeLabel(row.paymentMethod)}</td><td>{money(Number(row.amount))}</td><td>{row.branch || '-'}</td><td>{row.staff || '-'}</td><td>{row.note || '-'}</td></tr>)}{rows.length === 0 ? <tr><td colSpan={8} className="tableEmptyState">{'Kh\u00f4ng c\u00f3 d\u00f2ng ti\u1ec1n n\u00e0o.'}</td></tr> : null}</tbody></FinanceTable></section>;
}

function DebtTab({ customerDebt, supplierDebt, onAdjust, can }: { customerDebt: DebtRow[]; supplierDebt: DebtRow[]; onAdjust: (kind: 'customers' | 'suppliers', formData: FormData) => Promise<boolean>; can: (permission: string) => boolean }) {
  const [adjustKind, setAdjustKind] = useState<'customers' | 'suppliers'>('customers');
  const adjustmentRows = adjustKind === 'customers' ? customerDebt : supplierDebt;
  return (
    <>
      <section className="panel financeDebtAdjustment">
        <div className="sectionHeader"><h2>Điều chỉnh công nợ thủ công</h2><span>Ghi nhận vào sổ công nợ để truy vết</span></div>
        <form action={async (formData) => { await onAdjust(adjustKind, formData); }} className="formGrid">
          <label>Đối tượng<select value={adjustKind} onChange={(event) => setAdjustKind(event.target.value as 'customers' | 'suppliers')}><option value="customers">Khách hàng</option><option value="suppliers">Nhà cung cấp</option></select></label>
          <label>Chọn hồ sơ<select name="partyId" required><option value="">Chọn hồ sơ</option>{adjustmentRows.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <label>Loại điều chỉnh<select name="direction" defaultValue="INCREASE"><option value="INCREASE">Tăng công nợ</option><option value="DECREASE">Giảm công nợ</option></select></label>
          <label>Số tiền<input name="amount" type="number" min={1} required /></label>
          <label>Hạn thanh toán<input name="dueDate" type="date" /></label>
          <label className="span2">Ghi chú<input name="description" required /></label>
          <div><button type="submit" disabled={!can('finance.debt.adjust')}>Ghi điều chỉnh</button></div>
        </form>
      </section>
      <div className="debtGrid">
      <section className="panel financeList">
        <div className="sectionHeader"><h2>Công nợ khách hàng</h2><span>{customerDebt.length} khách hàng · {customerDebt.filter((row) => row.aging.overdueTotal > 0).length} quá hạn</span></div>
        <div className="fitTableWrap compactListTableWrap"><table className="financeTable compactListTable">
          <thead><tr><th>Khách hàng</th><th>Số điện thoại</th><th>Tổng phải thu</th><th>Đã thu</th><th>Trong hạn</th><th>Quá hạn</th><th>Còn lại</th></tr></thead>
          <tbody>
            {customerDebt.map((row) => <tr key={row.id}><td><strong>{row.name}</strong>{row.aging.overdueTotal > 0 ? <StatusPill status="OVERDUE" /> : null}</td><td>{row.phone || '-'}</td><td>{money(row.debitTotal)}</td><td>{money(row.creditTotal)}</td><td>{money(row.aging.current)}</td><td><strong className={row.aging.overdueTotal > 0 ? 'dangerText' : ''} title={agingTitle(row.aging)}>{money(row.aging.overdueTotal)}</strong></td><td><strong style={{color: row.balance > 0 ? '#b20000' : 'inherit'}}>{money(row.balance)}</strong></td></tr>)}
            {customerDebt.length === 0 ? <tr><td colSpan={7} className="tableEmptyState">Không có công nợ khách hàng.</td></tr> : null}
          </tbody>
        </table></div>
      </section>
      <section className="panel financeList">
        <div className="sectionHeader"><h2>Công nợ nhà cung cấp</h2><span>{supplierDebt.length} nhà cung cấp · {supplierDebt.filter((row) => row.aging.overdueTotal > 0).length} quá hạn</span></div>
        <div className="fitTableWrap compactListTableWrap"><table className="financeTable compactListTable">
          <thead><tr><th>Nhà cung cấp</th><th>Số điện thoại</th><th>Tổng phải trả</th><th>Đã trả</th><th>Trong hạn</th><th>Quá hạn</th><th>Còn lại</th></tr></thead>
          <tbody>
            {supplierDebt.map((row) => <tr key={row.id}><td><strong>{row.name}</strong>{row.aging.overdueTotal > 0 ? <StatusPill status="OVERDUE" /> : null}</td><td>{row.phone || '-'}</td><td>{money(row.debitTotal)}</td><td>{money(row.creditTotal)}</td><td>{money(row.aging.current)}</td><td><strong className={row.aging.overdueTotal > 0 ? 'dangerText' : ''} title={agingTitle(row.aging)}>{money(row.aging.overdueTotal)}</strong></td><td><strong style={{color: row.balance > 0 ? '#b20000' : 'inherit'}}>{money(row.balance)}</strong></td></tr>)}
            {supplierDebt.length === 0 ? <tr><td colSpan={7} className="tableEmptyState">Không có công nợ nhà cung cấp.</td></tr> : null}
          </tbody>
        </table></div>
      </section>
      </div>
    </>
  );
}
const CURRENCIES = ['VND', 'USD', 'EUR', 'JPY', 'KRW', 'CNY', 'THB', 'SGD', 'AUD', 'GBP'];

function currencyPayload(formData: FormData) {
  const currency = text(formData.get('currency')) || 'VND';
  return currency === 'VND' ? { currency } : { currency, foreignAmount: number(formData.get('foreignAmount')), exchangeRate: number(formData.get('exchangeRate')) };
}

/** VND amount input, or foreign amount × exchange rate when money moved in another currency (TourKit: Loại tiền, Tỷ giá). */
function ForeignAmountFields({ amountName, label }: { amountName: string; label: string }) {
  const [currency, setCurrency] = useState('VND');
  const [foreign, setForeign] = useState(0);
  const [rate, setRate] = useState(0);
  const computed = Math.round(foreign * rate);
  return <>
    <label>Loại tiền<select name="currency" value={currency} onChange={(event) => setCurrency(event.target.value)}>{CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}</select></label>
    {currency !== 'VND' ? <>
      <label>Số tiền {currency}<input name="foreignAmount" type="number" min={0} step="0.01" required value={foreign || ''} onChange={(event) => setForeign(Number(event.target.value) || 0)} /></label>
      <label>Tỷ giá (1 {currency} = ? đ)<input name="exchangeRate" type="number" min={0} step="0.0001" required value={rate || ''} onChange={(event) => setRate(Number(event.target.value) || 0)} /></label>
      <label>{label} (VND)<input name={amountName} type="number" readOnly value={computed} /></label>
    </> : <label>{label}<input name={amountName} type="number" min={1} required defaultValue={0} /></label>}
  </>;
}

function ForeignAmountNote({ row }: { row: { currency?: string; exchangeRate?: string | number; foreignAmount?: string | number | null } }) {
  if (!row.currency || row.currency === 'VND' || row.foreignAmount == null) return null;
  return <span>{Number(row.foreignAmount).toLocaleString('vi-VN')} {row.currency} × {Number(row.exchangeRate).toLocaleString('vi-VN')}</span>;
}

type VoucherComment = { id: string; content: string; createdBy: string | null; createdAt: string; canDelete: boolean };

/** Discussion thread on one receipt or payment voucher. */
function VoucherDiscussion({ kind, id, code, onClose }: { kind: 'receipts' | 'payments'; id: string; code: string; onClose: () => void }) {
  const [rows, setRows] = useState<VoucherComment[]>([]);
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `${API_URL}/api/finance/${kind}/${id}/comments`;
  useEffect(() => {
    let alive = true;
    fetch(base, { credentials: 'include', headers: authHeaders(false), cache: 'no-store' })
      .then(async (response) => { const data = await response.json().catch(() => null); if (!response.ok) throw new Error(apiMessage(data ?? {}, response)); if (alive) setRows(Array.isArray(data) ? data : []); })
      .catch((caught: Error) => alive && setError(caught.message || 'Không tải được nội dung trao đổi.'));
    return () => { alive = false; };
  }, [base]);
  async function send() {
    if (!content.trim()) return;
    setBusy(true); setError('');
    const response = await fetch(base, { method: 'POST', credentials: 'include', headers: authHeaders(), body: JSON.stringify({ content: content.trim() }) }).catch(() => null);
    const data = await response?.json().catch(() => ({}));
    if (response?.ok) { setRows((current) => [...current, data]); setContent(''); } else setError(response ? apiMessage(data ?? {}, response) : 'Không gửi được.');
    setBusy(false);
  }
  async function remove(commentId: string) {
    if (!window.confirm('Xóa nội dung này?')) return;
    const response = await fetch(`${base}/${commentId}`, { method: 'DELETE', credentials: 'include', headers: authHeaders(false) }).catch(() => null);
    if (response?.ok) setRows((current) => current.filter((row) => row.id !== commentId)); else setError('Không xóa được.');
  }
  return <div className="modalOverlay" role="dialog" aria-modal="true" aria-label={`Trao đổi ${code}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modalPanel financeModalPanel">
    <header><h2>Trao đổi trên phiếu {code}</h2><button type="button" className="secondaryButton iconButton" aria-label="Đóng" onClick={onClose}><X size={16} /></button></header>
    {error ? <p className="error" role="alert">{error}</p> : null}
    <div className="voucherDiscussion">{rows.length ? rows.map((row) => <div key={row.id} className="voucherComment"><div><strong>{row.createdBy || 'Không rõ'}</strong> <span>{new Date(row.createdAt).toLocaleString('vi-VN')}</span>{row.canDelete ? <button type="button" className="dangerButton iconButton" aria-label="Xóa" onClick={() => remove(row.id)}><Trash2 size={12} /></button> : null}</div><p>{row.content}</p></div>) : <p className="tableEmptyState">Chưa có trao đổi nào.</p>}</div>
    <label>Nội dung<textarea rows={3} maxLength={4000} value={content} onChange={(event) => setContent(event.target.value)} placeholder="Ghi chú cho kế toán, người duyệt..." /></label>
    <div className="modalActions"><button type="button" disabled={busy || !content.trim()} onClick={send}>Gửi</button></div>
  </section></div>;
}

function FinanceModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const [dirty, setDirty] = useState(false);
  const requestClose = () => {
    if (!dirty || window.confirm('Đóng biểu mẫu? Dữ liệu chưa lưu sẽ bị mất.')) onClose();
  };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') requestClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dirty]);
  return <div className="modalOverlay" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => { if (event.target === event.currentTarget) requestClose(); }}><section className="modalPanel financeModalPanel" onInput={() => setDirty(true)}><header><h2>{title}</h2><button type="button" className="secondaryButton iconButton" onClick={requestClose} aria-label="Đóng"><X size={18} /></button></header>{children}</section></div>;
}


function FinanceTable({ title, count, action, children }: { title: string; count: number; action?: React.ReactNode; children: React.ReactNode }) {
  return <section className="panel financeList"><div className="sectionHeader"><h2>{title}</h2><div className="sectionActions"><span>{count} dòng</span>{action}</div></div><div className="fitTableWrap compactListTableWrap"><table className="financeTable compactListTable">{children}</table></div></section>;
}
function Metric({ label, value }: { label: string; value: string | number }) { return <article className="metric"><span>{label}</span><strong>{value}</strong></article>; }
function authHeaders(json = true) { return { Accept: 'application/json', ...(json ? { 'Content-Type': 'application/json' } : {}) }; }
async function getJson(path: string) { const response = await fetch(`${API_URL}${path}`, { cache: 'no-store', credentials: 'include', headers: authHeaders() }); if (!response.ok) { const data = await response.json().catch(() => ({})); throw new Error(data.message || response.statusText || `HTTP ${response.status}`); } return response.json(); }
function money(value: number) { return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value || 0); }
let financeCatalogEntries: FinanceCatalogEntry[] = [];
function financeLabel(value: unknown) {
  const key = String(value ?? '').trim();
  if (!key) return '-';
  const label = catalogLabel(financeCatalogEntries, key);
  return label === key && key.includes('_') ? 'Khác' : label;
}
function primaryReceiptName(row: Receipt) { return row.receiptName || row.payerName || row.orders?.[0]?.tourName || row.receiptCode || '-'; }
function secondaryReceiptCode(row: Receipt) { return row.receiptCode && row.receiptCode !== primaryReceiptName(row) ? `Mã: ${row.receiptCode}` : ''; }
function primaryPaymentName(row: Payment) { return row.voucherName || row.receiverName || row.voucherCode || '-'; }
function secondaryPaymentCode(row: Payment) { return row.voucherCode && row.voucherCode !== primaryPaymentName(row) ? `Mã: ${row.voucherCode}` : ''; }
function primaryInvoiceName(row: Invoice) { return row.companyName || row.customerName || row.invoiceNumber || row.invoiceCode || '-'; }
function secondaryInvoiceCode(row: Invoice) { return row.invoiceCode && row.invoiceCode !== primaryInvoiceName(row) ? `Mã: ${row.invoiceCode}` : row.invoiceNumber && row.invoiceNumber !== primaryInvoiceName(row) ? `Số: ${row.invoiceNumber}` : ''; }
function date(value?: string) { return value ? new Date(value).toLocaleDateString('vi-VN') : '-'; }
function text(value: FormDataEntryValue | null) { return typeof value === 'string' ? value.trim() : ''; }
function number(value: FormDataEntryValue | null) { return Number(text(value) || 0); }
function errorText(error: unknown) { return error instanceof Error ? error.message : String(error || 'Lỗi không xác định'); }
function canRunAction(status: string, action: 'approve' | 'reject' | 'cancel') {
  if (action === 'approve' || action === 'reject') return ['DRAFT', 'PENDING'].includes(status);
  if (action === 'cancel') return status === 'APPROVED';
  return false;
}
function StatusPill({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const extra = status === 'OVERDUE' ? 'status-overdue' : status === 'RECEIPT' ? 'status-receipt' : status === 'PAYMENT' ? 'status-payment' : `status-${normalized}`;
  return <span className={`statusPill ${extra}`}>{status === 'OVERDUE' ? 'Quá hạn' : viStatus(status)}</span>;
}
function RowActions({ disabled, busy, status, code, onAction, onDiscuss }: { onDiscuss?: () => void; disabled: boolean; busy: boolean; status: string; code: string; onAction: (action: 'approve' | 'reject' | 'cancel') => void }) {
  const run = (action: 'approve' | 'reject' | 'cancel', label: string) => {
    const consequence = action === 'cancel' ? 'Thao tác này sẽ tạo bút toán đảo cho chứng từ đã duyệt.' : action === 'reject' ? 'Chứng từ sẽ chuyển sang trạng thái từ chối.' : 'Chứng từ sẽ được ghi nhận vào sổ tài chính.';
    if (window.confirm(`${label} chứng từ ${code}?

${consequence}`)) onAction(action);
  };
  const actionDisabled = disabled || busy;
  return <div className="financeActions"><button type="button" className="secondaryButton iconButton financeApproveButton" title="Duyệt chứng từ" aria-label={`Duyệt ${code}`} disabled={actionDisabled || !canRunAction(status, 'approve')} onClick={() => run('approve', 'Duyệt')}><CheckCircle2 size={16} /></button><button type="button" className="secondaryButton iconButton financeRejectButton" title="Từ chối chứng từ" aria-label={`Từ chối ${code}`} disabled={actionDisabled || !canRunAction(status, 'reject')} onClick={() => run('reject', 'Từ chối')}><XCircle size={16} /></button><button type="button" className="dangerButton iconButton" title="Hủy chứng từ đã duyệt" aria-label={`Hủy ${code}`} disabled={actionDisabled || !canRunAction(status, 'cancel')} onClick={() => run('cancel', 'Hủy')}><X size={16} /></button>{onDiscuss ? <button type="button" className="secondaryButton iconButton" title="Trao đổi trên phiếu" aria-label={`Trao đổi ${code}`} onClick={onDiscuss}><MessageSquare size={16} /></button> : null}</div>;
}
function apiMessage(data: any, response: Response) {
  return Array.isArray(data?.message) ? data.message.join('; ') : data?.message || response.statusText || `HTTP ${response.status}`;
}
function agingTitle(aging: DebtAging) {
  return `Quá hạn 1-30 ngày: ${money(aging.overdue1To30)}; 31-60 ngày: ${money(aging.overdue31To60)}; 61-90 ngày: ${money(aging.overdue61To90)}; trên 90 ngày: ${money(aging.overdueOver90)}`;
}

/** Refund totals by approval state (refunds waiting for approval vs already paid back). */
function refundTotals(rows: Array<{ approvalStatus: string; paymentAmount: number | string }>) {
  const sum = (filter: (status: string) => boolean) => rows.filter((row) => filter(row.approvalStatus)).reduce((total, row) => total + Number(row.paymentAmount || 0), 0);
  return {
    waiting: sum((status) => status === 'DRAFT' || status === 'PENDING'),
    refunded: sum((status) => status === 'APPROVED'),
    waitingCount: rows.filter((row) => row.approvalStatus === 'DRAFT' || row.approvalStatus === 'PENDING').length,
  };
}

function RefundSummary({ rows }: { rows: Payment[] }) {
  const totals = refundTotals(rows as unknown as Array<{ approvalStatus: string; paymentAmount: number | string }>);
  return (
    <section className="metrics financeMetrics">
      <Metric label="Phiếu hoàn chờ duyệt" value={totals.waitingCount} />
      <Metric label="Số tiền chờ hoàn" value={money(totals.waiting)} />
      <Metric label="Đã hoàn cho khách" value={money(totals.refunded)} />
    </section>
  );
}
