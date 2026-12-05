'use client';
import { ChevronLeft, ChevronRight, Loader2, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';

type AllotmentRow = {
  id: string;
  sku: string | null;
  serviceName: string;
  startDate: string | null;
  endDate: string | null;
  dayType: string;
  allotmentQty: number;
  bookedQty: number;
  lockedQty: number;
  remainingQty: number;
  computedStatus: string;
  supplier: { id: string; name: string; supplierCode?: string | null; province?: string | null } | null;
};

const statusLabels: Record<string, string> = {
  ACTIVE: 'Đang bán',
  INACTIVE: 'Ngừng hoạt động',
  STOP_SELL: 'Dừng bán',
  COD_LOCKED: 'Đã qua hạn cắt phòng',
};
const dayTypeLabels: Record<string, string> = {
  ALL_DAYS: 'Mọi ngày',
  WEEKDAY: 'Ngày thường',
  WEEKEND: 'Cuối tuần',
  HOLIDAY: 'Ngày lễ',
  PEAK: 'Cao điểm',
};
const weekdayShort = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const spans = [
  { days: 7, label: '7 ngày' },
  { days: 14, label: '14 ngày' },
  { days: 30, label: '30 ngày' },
];

const localDate = (value: Date) => {
  const month = String(value.getMonth() + 1).padStart(2, '0');
  return `${value.getFullYear()}-${month}-${String(value.getDate()).padStart(2, '0')}`;
};
const parseDay = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  return new Date(year, month - 1, day);
};
const addDays = (value: Date, days: number) => new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
const today = () => parseDay(localDate(new Date()));
const dateOnly = (value: string | null) => (value ? value.slice(0, 10).split('-').reverse().join('/') : '…');
const searchText = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

// Allotment dates are stored as date-only (UTC midnight), so compare the YYYY-MM-DD parts.
function appliesOn(row: AllotmentRow, day: Date) {
  const key = localDate(day);
  if (row.startDate && key < row.startDate.slice(0, 10)) return false;
  if (row.endDate && key > row.endDate.slice(0, 10)) return false;
  const weekend = day.getDay() === 0 || day.getDay() === 6;
  if (row.dayType === 'WEEKDAY') return !weekend;
  if (row.dayType === 'WEEKEND') return weekend;
  // shortcut: HOLIDAY/PEAK show on every day in range, there is no holiday calendar yet.
  return true;
}

function cellStyle(row: AllotmentRow) {
  if (row.computedStatus === 'INACTIVE' || row.computedStatus === 'STOP_SELL') return { background: '#f3f4f6', color: '#6b7280' };
  if (row.remainingQty <= 0) return { background: '#fee2e2', color: '#b91c1c' };
  if (row.remainingQty <= Math.max(1, Math.ceil(row.allotmentQty * 0.2))) return { background: '#fef3c7', color: '#92400e' };
  return { background: '#dcfce7', color: '#166534' };
}

export default function RoomFundClient() {
  const [rows, setRows] = useState<AllotmentRow[]>([]);
  const [start, setStart] = useState(today);
  const [span, setSpan] = useState(14);
  const [search, setSearch] = useState('');
  const [province, setProvince] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const load = async (nextStart = start, nextSpan = span) => {
    setLoading(true);
    setMessage('');
    try {
      const query = new URLSearchParams({ startDate: localDate(nextStart), endDate: localDate(addDays(nextStart, nextSpan - 1)) });
      const response = await authFetch('/api/suppliers/hotel-allotments/inventory?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được quỹ phòng');
      setRows(await response.json());
      setStart(nextStart);
      setSpan(nextSpan);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được quỹ phòng');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Load once on open; later loads come from the buttons.
  }, []);

  const days = useMemo(() => Array.from({ length: span }, (_, index) => addDays(start, index)), [start, span]);
  const provinces = useMemo(
    () => Array.from(new Set(rows.map((row) => row.supplier?.province).filter((value): value is string => Boolean(value)))).sort(),
    [rows],
  );
  const visible = useMemo(() => {
    const needle = searchText(search.trim());
    return rows
      .filter((row) => !province || row.supplier?.province === province)
      .filter((row) => !needle || searchText([row.supplier?.name, row.supplier?.supplierCode, row.serviceName, row.sku].filter(Boolean).join(' ')).includes(needle))
      .sort((left, right) => (left.supplier?.name || '').localeCompare(right.supplier?.name || '', 'vi') || left.serviceName.localeCompare(right.serviceName, 'vi'));
  }, [rows, search, province]);
  const totals = visible.reduce(
    (sum, row) => ({
      allotment: sum.allotment + row.allotmentQty,
      booked: sum.booked + row.bookedQty,
      locked: sum.locked + row.lockedQty,
      remaining: sum.remaining + row.remainingQty,
    }),
    { allotment: 0, booked: 0, locked: 0, remaining: 0 },
  );
  const todayKey = localDate(new Date());

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Dòng quỹ phòng</span><strong>{visible.length}</strong></div>
        <div className="metric"><span>Tổng quỹ</span><strong>{totals.allotment}</strong></div>
        <div className="metric"><span>Đã bán</span><strong>{totals.booked}</strong></div>
        <div className="metric"><span>Đang khóa</span><strong>{totals.locked}</strong></div>
        <div className="metric"><span>Còn lại</span><strong>{totals.remaining}</strong></div>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Tìm khách sạn
            <input placeholder="Tên, mã khách sạn, hạng phòng" value={search} onChange={(event) => setSearch(event.target.value)} />
          </label>
          <label>
            Tỉnh thành
            <select value={province} onChange={(event) => setProvince(event.target.value)}>
              <option value="">Tất cả</option>
              {provinces.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <label>
            Từ ngày
            <input type="date" value={localDate(start)} onChange={(event) => event.target.value && setStart(parseDay(event.target.value))} />
          </label>
          <label>
            Số ngày
            <select value={span} onChange={(event) => setSpan(Number(event.target.value))}>
              {spans.map((item) => <option key={item.days} value={item.days}>{item.label}</option>)}
            </select>
          </label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(addDays(start, -span))}>
            <ChevronLeft size={17} /> Trước
          </button>
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(today())}>Hôm nay</button>
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(addDays(start, span))}>
            Sau <ChevronRight size={17} />
          </button>
          <button type="button" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={17} /> : <Search size={17} />} Xem
          </button>
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      <section className="panel listPanel">
        <p>
          Mỗi ô là số phòng còn lại của dòng quỹ trong ngày đó. Xanh: còn nhiều, vàng: sắp hết, đỏ: hết phòng, xám: dừng bán.
          {' '}Số đã bán và đang khóa được tính chung cho cả thời gian của dòng quỹ. Muốn điều chỉnh, mở mục Nhà cung cấp khách sạn.
        </p>
        <div className="fitTableWrap">
          <table className="fitTable compactListTable">
            <thead>
              <tr>
                <th style={{ minWidth: 180 }}>Khách sạn</th>
                <th style={{ minWidth: 160 }}>Hạng phòng</th>
                <th>Áp dụng</th>
                {days.map((day) => {
                  const key = localDate(day);
                  const weekend = day.getDay() === 0 || day.getDay() === 6;
                  return (
                    <th key={key} style={{ minWidth: 48, textAlign: 'center', background: key === todayKey ? '#dbeafe' : weekend ? '#f8fafc' : undefined }}>
                      {weekdayShort[day.getDay()]}
                      <br />
                      {String(day.getDate()).padStart(2, '0')}/{String(day.getMonth() + 1).padStart(2, '0')}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => (
                <tr key={row.id}>
                  <td>
                    <strong>{row.supplier?.name || '—'}</strong>
                    <br />
                    {[row.supplier?.supplierCode, row.supplier?.province].filter(Boolean).join(' · ')}
                  </td>
                  <td>
                    {row.serviceName}
                    {row.sku ? <><br />{row.sku}</> : null}
                  </td>
                  <td>
                    {dateOnly(row.startDate)} – {dateOnly(row.endDate)}
                    <br />
                    {dayTypeLabels[row.dayType] || row.dayType} · {statusLabels[row.computedStatus] || row.computedStatus}
                  </td>
                  {days.map((day) => (
                    <td key={localDate(day)} style={{ textAlign: 'center', ...(appliesOn(row, day) ? cellStyle(row) : {}) }}>
                      {appliesOn(row, day) ? (
                        <span title={`Quỹ ${row.allotmentQty} · Đã bán ${row.bookedQty} · Đang khóa ${row.lockedQty} · Còn ${row.remainingQty}`}>{row.remainingQty}</span>
                      ) : ''}
                    </td>
                  ))}
                </tr>
              ))}
              {!visible.length ? (
                <tr>
                  <td colSpan={span + 3} className="orderListEmptyCell">{loading ? 'Đang tải quỹ phòng…' : 'Không có quỹ phòng trong khoảng ngày này.'}</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
