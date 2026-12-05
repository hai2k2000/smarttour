'use client';
import { Loader2, Search } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';
import { orderTypeLabels } from '../customer-debts/CustomerDebtsClient';

export type DepartureRow = {
  id: string;
  type: string;
  systemCode: string;
  name: string;
  tourCode: string | null;
  marketGroup: string | null;
  startDate: string | null;
  endDate: string | null;
  status: string;
  adultQty: number;
  childQty: number;
  customerName: string | null;
  operatorOwner: string | null;
  branch: string | null;
};

export type DepartureData = {
  summary: { groups: number; pax: number; upcoming: number; running: number; completed: number; unsettled: number; cancelled: number };
  rows: DepartureRow[];
};

type SetFilter = (key: string, value: string) => void;

const statusLabels: Record<string, string> = {
  UPCOMING: 'Sắp khởi hành',
  RUNNING: 'Đang chạy',
  COMPLETED: 'Chưa quyết toán',
  SETTLED: 'Đã quyết toán',
  CANCELLED: 'Huỷ',
};
const weekdays = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

const dateOnly = (value: string | null) => (value ? value.slice(0, 10).split('-').reverse().join('/') : '-');
const localDate = (value: Date) => {
  const month = String(value.getMonth() + 1).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${String(value.getDate()).padStart(2, '0')}`;
};
const groupTitle = (key: string) => {
  if (!key) return 'Chưa có ngày';
  const [year, month, day] = key.split('-').map(Number);
  return `${weekdays[new Date(year, month - 1, day).getDay()]}, ${dateOnly(key)}`;
};
const paxOf = (row: DepartureRow) => Number(row.adultQty || 0) + Number(row.childQty || 0);

function SummaryCards({ summary, setFilter }: { summary: DepartureData['summary']; setFilter: SetFilter }) {
  const cards: Array<[string, number, string]> = [
    ['Tổng đoàn', summary.groups, ''],
    ['Tổng khách', summary.pax, ''],
    ['Sắp khởi hành', summary.upcoming, 'UPCOMING'],
    ['Đang chạy', summary.running, 'RUNNING'],
    ['Đã hoàn thành', summary.completed, ''],
    ['Chưa quyết toán', summary.unsettled, 'COMPLETED'],
  ];
  return (
    <section className="metrics orderMetrics">
      {cards.map(([label, value, status]) => (
        <button
          className="metric metricTone-blue"
          type="button"
          key={label}
          disabled={!status}
          onClick={() => setFilter('status', status)}
        >
          <span>{label}</span>
          <strong>{value.toLocaleString('vi-VN')}</strong>
        </button>
      ))}
    </section>
  );
}

type FiltersProps = { filters: Record<string, string>; setFilter: SetFilter; loading: boolean; load: () => void; message: string };

function DepartureFilters({ filters, setFilter, loading, load, message }: FiltersProps) {
  const setRange = (from: Date, to: Date) => {
    setFilter('startFrom', localDate(from));
    setFilter('startTo', localDate(to));
  };
  const thisWeek = () => {
    const today = new Date();
    const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7));
    setRange(monday, new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
  };
  const thisMonth = () => {
    const today = new Date();
    setRange(new Date(today.getFullYear(), today.getMonth(), 1), new Date(today.getFullYear(), today.getMonth() + 1, 0));
  };
  const next30Days = () => {
    const today = new Date();
    setRange(today, new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30));
  };
  return (
    <section className="panel filterPanel">
      <div className="filterGrid">
        <label>
          Loại tour
          <select value={filters.type || ''} onChange={(event) => setFilter('type', event.target.value)}>
            <option value="">Tất cả</option>
            {Object.entries(orderTypeLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>
          Trạng thái
          <select value={filters.status || ''} onChange={(event) => setFilter('status', event.target.value)}>
            <option value="">Tất cả</option>
            {Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>
          Thị trường
          <input value={filters.marketGroup || ''} onChange={(event) => setFilter('marketGroup', event.target.value)} />
        </label>
        <label>
          Từ ngày
          <input type="date" value={filters.startFrom || ''} onChange={(event) => setFilter('startFrom', event.target.value)} />
        </label>
        <label>
          Đến ngày
          <input type="date" value={filters.startTo || ''} onChange={(event) => setFilter('startTo', event.target.value)} />
        </label>
        <label>
          NV điều hành
          <input value={filters.operatorOwner || ''} onChange={(event) => setFilter('operatorOwner', event.target.value)} />
        </label>
        <label>
          Tìm kiếm
          <input
            placeholder="Mã, tên tour, khách"
            value={filters.search || ''}
            onChange={(event) => setFilter('search', event.target.value)}
          />
        </label>
      </div>
      <div className="hotelFormActions orderActions">
        <button type="button" disabled={loading} onClick={load}>
          {loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc
        </button>
        <button type="button" className="secondaryButton" onClick={thisWeek}>Tuần này</button>
        <button type="button" className="secondaryButton" onClick={thisMonth}>Tháng này</button>
        <button type="button" className="secondaryButton" onClick={next30Days}>30 ngày tới</button>
      </div>
      {message ? <p className="formMessage">{message}</p> : null}
    </section>
  );
}

const columns = ['Mã đơn', 'Tên tour', 'Loại', 'Thị trường', 'Ngày CI – CO', 'Số khách', 'Khách hàng', 'NV điều hành', 'Trạng thái'];

function DepartureGroup({ dateKey, rows }: { dateKey: string; rows: DepartureRow[] }) {
  const pax = rows.reduce((total, row) => total + paxOf(row), 0);
  return (
    <div>
      <h3>{groupTitle(dateKey)} — {rows.length} đoàn, {pax} khách</h3>
      <div className="fitTableWrap compactListTableWrap">
        <table className="fitTable orderListTable compactListTable">
          <thead>
            <tr>{columns.map((label) => <th key={label}>{label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const route = orderRouteByType[row.type];
              return (
                <tr key={row.id}>
                  <td>{route ? <a href={`/orders/${route}?open=${row.id}`}>{row.systemCode}</a> : row.systemCode}</td>
                  <td>{row.name}</td>
                  <td>{orderTypeLabels[row.type] || row.type}</td>
                  <td>{row.marketGroup || '-'}</td>
                  <td>{dateOnly(row.startDate)} – {dateOnly(row.endDate)}</td>
                  <td>{paxOf(row)} ({row.adultQty} NL + {row.childQty} TE)</td>
                  <td>{row.customerName || '-'}</td>
                  <td>{row.operatorOwner || '-'}</td>
                  <td><span className="statusChip">{statusLabels[row.status] || row.status}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DepartureScheduleClient({ initialData }: { initialData: DepartureData }) {
  const [data, setData] = useState(initialData);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const setFilter: SetFilter = (key, value) => setFilters((current) => ({ ...current, [key]: value }));
  const load = async () => {
    setLoading(true);
    setMessage('');
    try {
      const query = new URLSearchParams({ take: '200' });
      Object.entries(filters).forEach(([key, value]) => {
        if (value) query.set(key, value);
      });
      const response = await authFetch('/api/order-center/departures?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được lịch khởi hành');
      setData(await response.json());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được lịch khởi hành');
    } finally {
      setLoading(false);
    }
  };
  const groups = data.rows.reduce<Record<string, DepartureRow[]>>((result, row) => {
    const key = row.startDate?.slice(0, 10) || '';
    (result[key] ??= []).push(row);
    return result;
  }, {});
  return (
    <div className="orderPage">
      <SummaryCards summary={data.summary} setFilter={setFilter} />
      <DepartureFilters filters={filters} setFilter={setFilter} loading={loading} load={() => void load()} message={message} />
      <section className="panel listPanel">
        <h2>Lịch khởi hành theo ngày</h2>
        {Object.entries(groups).map(([dateKey, rows]) => <DepartureGroup key={dateKey} dateKey={dateKey} rows={rows} />)}
        {!data.rows.length ? <p className="tableEmptyState">Không có đoàn khởi hành trong khoảng này.</p> : null}
      </section>
    </div>
  );
}
