'use client';
import { Download, Loader2, Search } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';

type Level = 'OVERDUE' | 'TODAY' | 'SOON' | 'ON_TIME' | 'PAID';
type SummaryKey = 'toPay' | 'overdue' | 'dueSoon' | 'paid';
type SummaryItem = { amount: number; count: number };

export type PaymentRow = {
  id: string;
  voucherCode: string;
  supplierName: string | null;
  serviceType: string;
  serviceName: string;
  serviceDate: string;
  totalAmount: string | number;
  paidAmount: string | number;
  remainAmount: string | number;
  paymentDeadline: string | null;
  level: Level;
  overdueDays: number;
  order: { id: string; type: string; systemCode: string; name: string } | null;
};

export type PaymentScheduleData = { summary: Record<SummaryKey, SummaryItem>; rows: PaymentRow[] };

export const emptyPaymentSchedule: PaymentScheduleData = {
  summary: {
    toPay: { amount: 0, count: 0 },
    overdue: { amount: 0, count: 0 },
    dueSoon: { amount: 0, count: 0 },
    paid: { amount: 0, count: 0 },
  },
  rows: [],
};

const levelLabels: Record<Level, string> = {
  OVERDUE: 'Quá hạn',
  TODAY: 'Đến hạn hôm nay',
  SOON: 'Sắp đến hạn',
  ON_TIME: 'Trong hạn',
  PAID: 'Đã thanh toán',
};
const levelColors: Record<Level, string> = {
  OVERDUE: '#dc2626',
  TODAY: '#ea580c',
  SOON: '#d97706',
  ON_TIME: '#2563eb',
  PAID: '#16a34a',
};

// Thẻ "Đến hạn & 3 ngày tới" gộp hai mức TODAY + SOON nên lọc bằng khoảng hạn, không bằng level.
const cards: Array<{ key: SummaryKey; label: string; level?: Level; color: string }> = [
  { key: 'toPay', label: 'Tổng cần thanh toán', color: '#0f172a' },
  { key: 'overdue', label: 'Quá hạn', level: 'OVERDUE', color: '#dc2626' },
  { key: 'dueSoon', label: 'Đến hạn & 3 ngày tới', color: '#ea580c' },
  { key: 'paid', label: 'Đã thanh toán', level: 'PAID', color: '#16a34a' },
];

const columns = [
  'Mức', 'Mã phiếu', 'Nhà cung cấp', 'Loại dịch vụ', 'Dịch vụ', 'Ngày sử dụng', 'Hạn thanh toán',
  'Tổng tiền', 'Đã trả', 'Còn lại', 'Quá hạn (ngày)', 'Đơn hàng',
];

const dateOnly = (value: string | null | undefined) => (value ? value.slice(0, 10).split('-').reverse().join('/') : '-');
const money = (value: unknown) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
const localDate = (value: Date) => {
  const month = String(value.getMonth() + 1).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${String(value.getDate()).padStart(2, '0')}`;
};

export default function SupplierPaymentScheduleClient({ initialData, canExport }: { initialData: PaymentScheduleData; canExport: boolean }) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [activeCard, setActiveCard] = useState<SummaryKey | ''>('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [message, setMessage] = useState('');

  const setFilter = (key: string, value: string) => setFilters((current) => ({ ...current, [key]: value }));
  const buildQuery = (values: Record<string, string>) => {
    const query = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    return query;
  };

  const load = async (values = filters) => {
    setLoading(true);
    setMessage('');
    try {
      const query = buildQuery(values);
      query.set('take', '200');
      const response = await authFetch('/api/operation-vouchers/payment-schedule?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được lịch thanh toán nhà cung cấp');
      setData(await response.json());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được lịch thanh toán nhà cung cấp');
    } finally {
      setLoading(false);
    }
  };

  const selectCard = (key: SummaryKey) => {
    const next = activeCard === key ? '' : key;
    const card = cards.find((item) => item.key === key);
    const values: Record<string, string> = { ...filters, level: '' };
    if (next && card?.level) values.level = card.level;
    if (activeCard === 'dueSoon') {
      values.dueFrom = '';
      values.dueTo = '';
    }
    if (next === 'dueSoon') {
      const today = new Date();
      values.dueFrom = localDate(today);
      values.dueTo = localDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 3));
    }
    setActiveCard(next);
    setFilters(values);
    void load(values);
  };

  const exportCsv = async () => {
    setExporting(true);
    setMessage('');
    try {
      const response = await authFetch('/api/operation-vouchers/payment-schedule/export?' + buildQuery(filters).toString(), {
        headers: authHeaders(),
      });
      if (!response.ok) throw new Error('Không xuất được file CSV');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'lich-thanh-toan-ncc.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không xuất được file CSV');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        {cards.map((card) => (
          <button
            key={card.key}
            type="button"
            className="metric"
            style={{ borderColor: activeCard === card.key ? card.color : undefined }}
            onClick={() => selectCard(card.key)}
          >
            <span>{card.label}</span>
            <strong style={{ color: card.color }}>{money(data.summary[card.key].amount)}</strong>
            <small>{data.summary[card.key].count} đợt</small>
          </button>
        ))}
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Loại dịch vụ
            <input value={filters.serviceType || ''} onChange={(event) => setFilter('serviceType', event.target.value)} />
          </label>
          <label>
            Tìm kiếm
            <input
              placeholder="Mã phiếu, NCC, dịch vụ"
              value={filters.search || ''}
              onChange={(event) => setFilter('search', event.target.value)}
            />
          </label>
          <label>
            Hạn từ
            <input type="date" value={filters.dueFrom || ''} onChange={(event) => setFilter('dueFrom', event.target.value)} />
          </label>
          <label>
            Hạn đến
            <input type="date" value={filters.dueTo || ''} onChange={(event) => setFilter('dueTo', event.target.value)} />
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
        <div className="fitTableWrap compactListTableWrap">
          <table className="fitTable orderListTable compactListTable">
            <thead>
              <tr>{columns.map((label) => <th key={label}>{label}</th>)}</tr>
            </thead>
            <tbody>
              {data.rows.map((row) => {
                const route = row.order ? orderRouteByType[row.order.type] : undefined;
                return (
                  <tr key={row.id}>
                    <td>
                      <span className="statusChip" style={{ color: levelColors[row.level] }}>{levelLabels[row.level] || row.level}</span>
                    </td>
                    <td><a href={`/operation-vouchers?open=${row.id}`}>{row.voucherCode}</a></td>
                    <td>{row.supplierName || '-'}</td>
                    <td>{row.serviceType}</td>
                    <td>{row.serviceName}</td>
                    <td>{dateOnly(row.serviceDate)}</td>
                    <td>{dateOnly(row.paymentDeadline)}</td>
                    <td>{money(row.totalAmount)}</td>
                    <td>{money(row.paidAmount)}</td>
                    <td><strong>{money(row.remainAmount)}</strong></td>
                    <td>{row.overdueDays || '-'}</td>
                    <td>
                      {row.order && route ? <a href={`/orders/${route}?open=${row.order.id}`}>{row.order.systemCode}</a> : row.order?.systemCode || '-'}
                    </td>
                  </tr>
                );
              })}
              {!data.rows.length ? (
                <tr>
                  <td colSpan={columns.length} className="orderListEmptyCell">Không có đợt thanh toán phù hợp.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
