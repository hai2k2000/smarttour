'use client';

import { Download, Loader2, Search } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';

type DebtRow = {
  id: string;
  systemCode: string;
  name: string;
  type: string;
  customerName: string | null;
  customerPhone: string | null;
  bookingDate: string | null;
  startDate: string | null;
  endDate: string | null;
  operatorOwner: string | null;
  totalRevenue: string;
  paidAmount: string;
  remainingRevenue: string;
};

type DebtData = {
  rows: DebtRow[];
  totals: { totalRevenue: number; paidAmount: number; remainingRevenue: number };
};

type Filters = Record<string, string>;

const typeOptions = ['', 'FIT_TOUR', 'GIT_COMBO', 'LANDTOUR', 'HOTEL_BOOKING', 'SINGLE_SERVICE', 'FLIGHT_ORDER', 'GROUP_FLIGHT', 'VISA_ORDER'];
export const orderTypeLabels: Record<string, string> = {
  FIT_TOUR: 'Tour FIT',
  GIT_COMBO: 'Tour GIT / Combo',
  LANDTOUR: 'LandTour / Combo',
  HOTEL_BOOKING: 'Booking phòng khách sạn',
  SINGLE_SERVICE: 'Dịch vụ lẻ',
  FLIGHT_ORDER: 'Đơn vé máy bay',
  GROUP_FLIGHT: 'Đơn vé máy bay đoàn',
  VISA_ORDER: 'Đơn visa',
};

function money(value: unknown) {
  return Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });
}

function dateOnly(value: string | null) {
  if (!value) return '-';
  const [year, month, day] = value.slice(0, 10).split('-');
  return day && month && year ? day + '/' + month + '/' + year : '-';
}

function orderTypeLabel(value: string) {
  return value ? orderTypeLabels[value] || value : 'Tất cả';
}

function queryString(filters: Filters) {
  const params = new URLSearchParams({ hasDebt: 'true', compact: 'true', take: '100' });
  Object.entries(filters).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  return params.toString();
}

async function responseMessage(response: Response, fallback: string) {
  try {
    const data = await response.json();
    const message = data?.message;
    if (Array.isArray(message)) return message.join(', ');
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    return fallback;
  }
  return fallback;
}

export default function CustomerDebtsClient({ initialData, canExport }: { initialData: DebtData; canExport: boolean }) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState<Filters>({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  function setFilter(key: string, value: string) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  async function load() {
    setLoading(true);
    setMessage('Đang tải dữ liệu công nợ...');
    try {
      const response = await authFetch('/api/order-center?' + queryString(filters), { headers: authHeaders() });
      if (!response.ok) throw new Error(await responseMessage(response, 'Không tải được dữ liệu công nợ.'));
      setData(await response.json());
      setMessage('Đã cập nhật dữ liệu theo bộ lọc.');
    } catch (error) {
      setData({ rows: [], totals: { totalRevenue: 0, paidAmount: 0, remainingRevenue: 0 } });
      setMessage(error instanceof Error ? error.message : 'Không tải được dữ liệu công nợ.');
    } finally {
      setLoading(false);
    }
  }

  async function exp() {
    if (!canExport) return;
    setExporting(true);
    try {
      const params = new URLSearchParams(filters);
      params.set('hasDebt', 'true');
      const response = await authFetch('/api/order-center/export?' + params.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error(await responseMessage(response, 'Không xuất được CSV công nợ.'));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'customer-debts.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setMessage('Đã xuất CSV công nợ.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không xuất được CSV công nợ.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <article className="metric metricTone-blue"><span>Tổng thu</span><strong>{money(data.totals.totalRevenue)}</strong></article>
        <article className="metric metricTone-green"><span>Thực thu</span><strong>{money(data.totals.paidAmount)}</strong></article>
        <article className="metric metricTone-red"><span>Còn lại</span><strong>{money(data.totals.remainingRevenue)}</strong></article>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>Tìm tên khách, SĐT hoặc mã đơn<input value={filters.search || ''} onChange={(event) => setFilter('search', event.target.value)} /></label>
          <label>NV phụ trách<input value={filters.operatorOwner || ''} onChange={(event) => setFilter('operatorOwner', event.target.value)} /></label>
          <label>Loại dịch vụ<select value={filters.type || ''} onChange={(event) => setFilter('type', event.target.value)}>{typeOptions.map((item) => <option key={item || 'all'} value={item}>{orderTypeLabel(item)}</option>)}</select></label>
          <label>Ngày CI từ<input type="date" value={filters.startFrom || ''} onChange={(event) => setFilter('startFrom', event.target.value)} /></label>
          <label>Ngày CI đến<input type="date" value={filters.startTo || ''} onChange={(event) => setFilter('startTo', event.target.value)} /></label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" disabled={loading} onClick={() => void load()}>{loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc</button>
          {canExport ? <button type="button" disabled={exporting} className="secondaryButton" onClick={() => void exp()}>{exporting ? <Loader2 size={17} /> : <Download size={17} />} Xuất CSV</button> : null}
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      <section className="panel listPanel">
        <div className="sectionHeader"><h2>Danh sách công nợ khách hàng</h2><span>{data.rows.length} dòng</span></div>
        <div className="fitTableWrap compactListTableWrap">
          <table className="fitTable orderListTable compactListTable">
            <thead><tr>{['STT', 'Khách hàng', 'Đơn hàng', 'Loại dịch vụ', 'Ngày đặt', 'Ngày CI', 'Ngày CO', 'NV phụ trách', 'Tổng thu', 'Thực thu', 'Còn lại'].map((heading) => <th key={heading}>{heading}</th>)}</tr></thead>
            <tbody>
              {data.rows.map((row, index) => <tr key={row.id}>
                <td>{index + 1}</td>
                <td>{row.customerName || '-'}<br />{row.customerPhone || '-'}</td>
                <td>{orderRouteByType[row.type] ? <a href={'/orders/' + orderRouteByType[row.type] + '?open=' + row.id}>{row.systemCode}</a> : row.systemCode}<br />{row.name}</td>
                <td>{orderTypeLabel(row.type)}</td>
                <td>{dateOnly(row.bookingDate)}</td><td>{dateOnly(row.startDate)}</td><td>{dateOnly(row.endDate)}</td>
                <td>{row.operatorOwner || '-'}</td><td>{money(row.totalRevenue)}</td><td>{money(row.paidAmount)}</td><td>{money(row.remainingRevenue)}</td>
              </tr>)}
              {data.rows.length === 0 ? <tr><td colSpan={11} className="tableEmptyState">{loading ? 'Đang tải dữ liệu công nợ...' : 'Không có đơn còn nợ.'}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
