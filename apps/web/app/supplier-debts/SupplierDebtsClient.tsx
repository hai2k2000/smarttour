'use client';
import { Download, Loader2, Search, X } from 'lucide-react';
import { Fragment, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';
import { supplierCategoryLabel } from '../supplierCategoryLabel';

type DebtAging = {
  current: number;
  overdue1To30: number;
  overdue31To60: number;
  overdue61To90: number;
  overdueOver90: number;
  overdueTotal: number;
};

export type SupplierDebtRow = {
  id: string;
  code: string;
  name: string;
  phone?: string;
  province?: string | null;
  categoryName?: string | null;
  debitTotal: number;
  creditTotal: number;
  balance: number;
  aging: DebtAging;
};

type LedgerEntry = {
  id: string;
  sourceType: string;
  entryType: string;
  documentCode: string | null;
  documentDate: string | null;
  dueDate: string | null;
  description: string | null;
  debitAmount: string | number;
  creditAmount: string | number;
  order?: { id: string; type: string; systemCode: string } | null;
  operationVoucher?: { id: string; voucherCode: string } | null;
};

export type SupplierDebtData = {
  rows: SupplierDebtRow[];
  entries?: LedgerEntry[];
  summary: { debit: number; credit: number; balance: number; count: number };
};

export type SupplierCategoryOption = { id: string; name: string };

export const emptySupplierDebt: SupplierDebtData = { rows: [], entries: [], summary: { debit: 0, credit: 0, balance: 0, count: 0 } };

const sourceLabels: Record<string, string> = {
  ORDER: 'Đơn hàng',
  OPERATION_VOUCHER: 'Phiếu điều hành',
  FINANCE_RECEIPT: 'Phiếu thu',
  FINANCE_PAYMENT: 'Phiếu chi',
  FINANCE_INVOICE: 'Hoá đơn',
  COMMISSION: 'Hoa hồng',
  MANUAL: 'Điều chỉnh tay',
};
const entryLabels: Record<string, string> = {
  OPENING: 'Số dư đầu kỳ',
  DEBIT: 'Ghi nợ',
  CREDIT: 'Ghi có',
  ADJUSTMENT: 'Điều chỉnh',
  REVERSAL: 'Đảo bút toán',
};

const columns = [
  'Mã NCC', 'Nhà cung cấp', 'Loại NCC', 'Tỉnh thành', 'Phát sinh', 'Đã trả', 'Còn nợ',
  'Trong hạn', 'Quá hạn 1–30', '31–60', '61–90', 'Trên 90 ngày',
];
const entryColumns = ['Ngày chứng từ', 'Nguồn', 'Loại bút toán', 'Chứng từ', 'Diễn giải', 'Phát sinh', 'Đã trả', 'Hạn trả'];

const money = (value: unknown) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const dateOnly = (value: string | null | undefined) => (value ? value.slice(0, 10).split('-').reverse().join('/') : '-');

function DocumentCell({ entry }: { entry: LedgerEntry }) {
  if (entry.operationVoucher) {
    return <a href={`/operation-vouchers?open=${entry.operationVoucher.id}`}>{entry.operationVoucher.voucherCode}</a>;
  }
  const route = entry.order ? orderRouteByType[entry.order.type] : undefined;
  if (entry.order && route) return <a href={`/orders/${route}?open=${entry.order.id}`}>{entry.order.systemCode}</a>;
  return <>{entry.documentCode || entry.order?.systemCode || '-'}</>;
}

function EntriesPanel({ supplier, entries, loading, onClose }: {
  supplier: SupplierDebtRow;
  entries: LedgerEntry[];
  loading: boolean;
  onClose: () => void;
}) {
  return (
    <tr>
      <td colSpan={columns.length}>
        <div className="panel">
          <div className="sectionHeader">
            <h3>Bút toán của {supplier.name}</h3>
            <button type="button" className="secondaryButton iconTextButton" onClick={onClose}><X size={16} /> Đóng</button>
          </div>
          {loading ? <p><Loader2 size={16} /> Đang tải…</p> : null}
          {!loading ? (
            <table className="fitTable compactListTable">
              <thead>
                <tr>{entryColumns.map((label) => <th key={label}>{label}</th>)}</tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.id}>
                    <td>{dateOnly(entry.documentDate)}</td>
                    <td>{sourceLabels[entry.sourceType] || entry.sourceType}</td>
                    <td>{entryLabels[entry.entryType] || entry.entryType}</td>
                    <td><DocumentCell entry={entry} /></td>
                    <td>{entry.description || '-'}</td>
                    <td>{money(entry.creditAmount)}</td>
                    <td>{money(entry.debitAmount)}</td>
                    <td>{dateOnly(entry.dueDate)}</td>
                  </tr>
                ))}
                {!entries.length ? (
                  <tr>
                    <td colSpan={entryColumns.length}>Không có bút toán trong khoảng lọc.</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          ) : null}
        </div>
      </td>
    </tr>
  );
}

type Props = { initialData: SupplierDebtData; categories: SupplierCategoryOption[]; canExport: boolean };

export default function SupplierDebtsClient({ initialData, categories, canExport }: Props) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');
  const [openId, setOpenId] = useState('');
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);

  const setFilter = (key: string, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const buildQuery = (extra: Record<string, string> = {}) => {
    const query = new URLSearchParams();
    Object.entries({ ...filters, ...extra }).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    return query;
  };

  const load = async () => {
    setLoading(true);
    setMessage('');
    setOpenId('');
    try {
      const response = await authFetch('/api/finance/debt/suppliers?' + buildQuery({ take: '500' }).toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được công nợ nhà cung cấp');
      setData(await response.json());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được công nợ nhà cung cấp');
    } finally {
      setLoading(false);
    }
  };

  const toggleEntries = async (supplier: SupplierDebtRow) => {
    if (openId === supplier.id) {
      setOpenId('');
      return;
    }
    setOpenId(supplier.id);
    setEntries([]);
    setEntriesLoading(true);
    try {
      const query = buildQuery({ supplierId: supplier.id, take: '200' });
      const response = await authFetch('/api/finance/debt/suppliers?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được bút toán của nhà cung cấp');
      const result = (await response.json()) as SupplierDebtData;
      setEntries(Array.isArray(result.entries) ? result.entries : []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được bút toán của nhà cung cấp');
    } finally {
      setEntriesLoading(false);
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    setMessage('');
    try {
      const response = await authFetch('/api/finance/debt/suppliers/export?' + buildQuery().toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không xuất được file CSV');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'cong-no-nha-cung-cap.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không xuất được file CSV');
    } finally {
      setExporting(false);
    }
  };

  const overdueCount = data.rows.filter((row) => row.aging.overdueTotal > 0).length;

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Phát sinh phải trả</span><strong>{money(data.summary.debit)}</strong></div>
        <div className="metric"><span>Đã trả</span><strong>{money(data.summary.credit)}</strong></div>
        <div className="metric"><span>Còn nợ</span><strong style={{ color: '#dc2626' }}>{money(data.summary.balance)}</strong></div>
        <div className="metric"><span>Nhà cung cấp còn nợ</span><strong>{data.rows.length}</strong><small>{overdueCount} có khoản quá hạn</small></div>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Loại nhà cung cấp
            <select value={filters.categoryId || ''} onChange={(event) => setFilter('categoryId', event.target.value)}>
              <option value="">Tất cả</option>
              {categories.map((category) => <option key={category.id} value={category.id}>{supplierCategoryLabel(category.name)}</option>)}
            </select>
          </label>
          <label>
            Tỉnh thành
            <input value={filters.province || ''} onChange={(event) => setFilter('province', event.target.value)} />
          </label>
          <label>
            Từ ngày
            <input type="date" value={filters.from || ''} onChange={(event) => setFilter('from', event.target.value)} />
          </label>
          <label>
            Đến ngày
            <input type="date" value={filters.to || ''} onChange={(event) => setFilter('to', event.target.value)} />
          </label>
          <label>
            Tìm kiếm
            <input
              placeholder="Tên, mã, SĐT nhà cung cấp"
              value={filters.search || ''}
              onChange={(event) => setFilter('search', event.target.value)}
            />
          </label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc
          </button>
          {canExport ? (
            <button type="button" className="secondaryButton" disabled={exporting} onClick={() => void exportCsv()}>
              {exporting ? <Loader2 size={17} /> : <Download size={17} />} Xuất CSV
            </button>
          ) : null}
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      <section className="panel listPanel">
        <p>Bấm vào một nhà cung cấp để xem các bút toán.</p>
        <div className="fitTableWrap compactListTableWrap">
          <table className="fitTable orderListTable compactListTable">
            <thead>
              <tr>{columns.map((label) => <th key={label}>{label}</th>)}</tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <Fragment key={row.id}>
                  <tr onClick={() => void toggleEntries(row)} style={{ cursor: 'pointer' }}>
                    <td>{row.code || '-'}</td>
                    <td>
                      <strong>{row.name}</strong>
                      <br />
                      {row.phone || '-'}
                    </td>
                    <td>{row.categoryName ? supplierCategoryLabel(row.categoryName) : '-'}</td>
                    <td>{row.province || '-'}</td>
                    <td>{money(row.debitTotal)}</td>
                    <td>{money(row.creditTotal)}</td>
                    <td><strong>{money(row.balance)}</strong></td>
                    <td>{money(row.aging.current)}</td>
                    <td className={row.aging.overdue1To30 > 0 ? 'dangerText' : ''}>{money(row.aging.overdue1To30)}</td>
                    <td className={row.aging.overdue31To60 > 0 ? 'dangerText' : ''}>{money(row.aging.overdue31To60)}</td>
                    <td className={row.aging.overdue61To90 > 0 ? 'dangerText' : ''}>{money(row.aging.overdue61To90)}</td>
                    <td className={row.aging.overdueOver90 > 0 ? 'dangerText' : ''}>{money(row.aging.overdueOver90)}</td>
                  </tr>
                  {openId === row.id ? (
                    <EntriesPanel supplier={row} entries={entries} loading={entriesLoading} onClose={() => setOpenId('')} />
                  ) : null}
                </Fragment>
              ))}
              {!data.rows.length ? (
                <tr>
                  <td colSpan={columns.length} className="orderListEmptyCell">Không có nhà cung cấp còn nợ.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
