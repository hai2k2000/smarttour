'use client';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';

type ScheduleStatus = 'AVAILABLE' | 'BUSY' | 'CONFIRMED' | 'OPERATING' | 'COMPLETED' | 'CANCELLED';

type GuideSchedule = {
  id: string;
  title: string | null;
  startDate: string;
  endDate: string;
  status: ScheduleStatus | string;
  note: string | null;
  order: { id: string; type: string; systemCode: string; name: string; marketGroup: string | null } | null;
  tour: { id: string; code?: string | null; name?: string | null } | null;
};

type Guide = { id: string; guideCode: string; fullName: string; phone: string | null; schedules: GuideSchedule[] };

export type GuideCalendarData = {
  from: string;
  to: string;
  guides: Guide[];
  conflicts: Array<{ guideId: string; scheduleIds: string[] }>;
};

export const emptyGuideCalendar: GuideCalendarData = { from: '', to: '', guides: [], conflicts: [] };

const statusLabels: Record<string, string> = {
  AVAILABLE: 'Sẵn sàng',
  BUSY: 'Đang bận',
  CONFIRMED: 'Đã xác nhận',
  OPERATING: 'Đang điều hành',
  COMPLETED: 'Hoàn tất',
  CANCELLED: 'Đã hủy',
};
const statusColors: Record<string, string> = {
  AVAILABLE: '#dcfce7',
  BUSY: '#fee2e2',
  CONFIRMED: '#dbeafe',
  OPERATING: '#fef3c7',
  COMPLETED: '#e5e7eb',
  CANCELLED: '#f3f4f6',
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
const dateOnly = (value: string) => value.slice(0, 10).split('-').reverse().join('/');
// Schedule dates come back as UTC timestamps; read them in the browser's time zone so a VN-midnight start stays on its day.
const scheduleDay = (iso: string) => {
  const value = new Date(iso);
  return new Date(value.getFullYear(), value.getMonth(), value.getDate());
};
const scheduleDate = (iso: string) => scheduleDay(iso).toLocaleDateString('vi-VN');

function scheduleLabel(schedule: GuideSchedule) {
  return schedule.order?.systemCode || schedule.tour?.code || schedule.title || statusLabels[schedule.status] || schedule.status;
}

function ScheduleChip({ schedule, conflict }: { schedule: GuideSchedule; conflict: boolean }) {
  const route = schedule.order ? orderRouteByType[schedule.order.type] : undefined;
  const label = scheduleLabel(schedule);
  const title = [
    schedule.title || schedule.order?.name || schedule.tour?.name || '',
    `${scheduleDate(schedule.startDate)} – ${scheduleDate(schedule.endDate)}`,
    statusLabels[schedule.status] || schedule.status,
    schedule.order?.marketGroup ? `Thị trường: ${schedule.order.marketGroup}` : '',
    schedule.note || '',
    conflict ? 'Trùng lịch với lịch khác của hướng dẫn viên này' : '',
  ].filter(Boolean).join('\n');
  const style = {
    display: 'block',
    padding: '2px 4px',
    marginBottom: 2,
    borderRadius: 4,
    fontSize: 12,
    background: statusColors[schedule.status] || '#f3f4f6',
    border: conflict ? '2px solid #dc2626' : '1px solid transparent',
    textDecoration: schedule.status === 'CANCELLED' ? 'line-through' : undefined,
  };
  if (schedule.order && route) {
    return <a href={`/orders/${route}?open=${schedule.order.id}`} title={title} style={style}>{label}</a>;
  }
  return <span title={title} style={style}>{label}</span>;
}

export default function TourGuideCalendarClient({ initialData }: { initialData: GuideCalendarData }) {
  const initialFrom = initialData.from ? scheduleDay(initialData.from) : new Date();
  const [data, setData] = useState(initialData);
  const [start, setStart] = useState(() => new Date(initialFrom.getFullYear(), initialFrom.getMonth(), initialFrom.getDate()));
  const [span, setSpan] = useState(14);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [onlyConflicts, setOnlyConflicts] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  const days = useMemo(() => Array.from({ length: span }, (_, index) => addDays(start, index)), [start, span]);
  const conflictIds = useMemo(() => new Set(data.conflicts.flatMap((conflict) => conflict.scheduleIds)), [data.conflicts]);
  const conflictGuides = useMemo(() => new Set(data.conflicts.map((conflict) => conflict.guideId)), [data.conflicts]);
  const guides = onlyConflicts ? data.guides.filter((guide) => conflictGuides.has(guide.id)) : data.guides;

  const setFilter = (key: string, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  const load = async (nextStart = start, nextSpan = span) => {
    setLoading(true);
    setMessage('');
    try {
      const query = new URLSearchParams({ from: localDate(nextStart), to: localDate(addDays(nextStart, nextSpan - 1)) });
      Object.entries(filters).forEach(([key, value]) => {
        if (value) query.set(key, value);
      });
      const response = await authFetch('/api/tour-guides/schedules?' + query.toString(), { headers: authHeaders() });
      if (!response.ok) throw new Error('Không tải được lịch hướng dẫn viên');
      setData(await response.json());
      setStart(nextStart);
      setSpan(nextSpan);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được lịch hướng dẫn viên');
    } finally {
      setLoading(false);
    }
  };

  const schedulesOnDay = (guide: Guide, day: Date) => {
    // Schedules are datetimes with an exclusive end (same rule as the API overlap check).
    const dayStart = day.getTime();
    const dayEnd = addDays(day, 1).getTime();
    return guide.schedules.filter((schedule) => new Date(schedule.startDate).getTime() < dayEnd && new Date(schedule.endDate).getTime() > dayStart);
  };

  const todayKey = localDate(new Date());

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Hướng dẫn viên</span><strong>{data.guides.length}</strong></div>
        <div className="metric">
          <span>Lịch trong khoảng</span>
          <strong>{data.guides.reduce((total, guide) => total + guide.schedules.length, 0)}</strong>
        </div>
        <button type="button" className="metric" onClick={() => setOnlyConflicts((current) => !current)}>
          <span>Trùng lịch</span>
          <strong style={{ color: data.conflicts.length ? '#dc2626' : undefined }}>{data.conflicts.length}</strong>
          <small>{onlyConflicts ? 'Đang lọc HDV trùng lịch' : 'Bấm để chỉ xem HDV trùng lịch'}</small>
        </button>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Tìm hướng dẫn viên
            <input
              placeholder="Tên, mã, SĐT"
              value={filters.search || ''}
              onChange={(event) => setFilter('search', event.target.value)}
            />
          </label>
          <label>
            Thị trường
            <input value={filters.marketGroup || ''} onChange={(event) => setFilter('marketGroup', event.target.value)} />
          </label>
          <label>
            Trạng thái lịch
            <select value={filters.status || ''} onChange={(event) => setFilter('status', event.target.value)}>
              <option value="">Tất cả</option>
              {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Từ ngày
            <input
              type="date"
              value={localDate(start)}
              onChange={(event) => event.target.value && setStart(parseDay(event.target.value))}
            />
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
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(new Date())}>Hôm nay</button>
          <button type="button" className="secondaryButton" disabled={loading} onClick={() => void load(addDays(start, span))}>
            Sau <ChevronRight size={17} />
          </button>
          <button type="button" disabled={loading} onClick={() => void load()}>
            {loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc
          </button>
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      <section className="panel listPanel">
        <p>
          {dateOnly(localDate(start))} – {dateOnly(localDate(addDays(start, span - 1)))}.
          {' '}Di chuột vào ô để xem chi tiết; ô viền đỏ là lịch trùng.
        </p>
        <div className="fitTableWrap">
          <table className="fitTable compactListTable">
            <thead>
              <tr>
                <th style={{ minWidth: 180 }}>Hướng dẫn viên</th>
                {days.map((day) => {
                  const key = localDate(day);
                  const weekend = day.getDay() === 0 || day.getDay() === 6;
                  return (
                    <th key={key} style={{ minWidth: 72, background: key === todayKey ? '#dbeafe' : weekend ? '#f8fafc' : undefined }}>
                      {weekdayShort[day.getDay()]}
                      <br />
                      {String(day.getDate()).padStart(2, '0')}/{String(day.getMonth() + 1).padStart(2, '0')}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {guides.map((guide) => (
                <tr key={guide.id}>
                  <td>
                    <strong>{guide.fullName}</strong>
                    {conflictGuides.has(guide.id) ? <AlertTriangle size={14} color="#dc2626" style={{ marginLeft: 4 }} /> : null}
                    <br />
                    {guide.guideCode}{guide.phone ? ` · ${guide.phone}` : ''}
                  </td>
                  {days.map((day) => (
                    <td key={localDate(day)} style={{ verticalAlign: 'top' }}>
                      {schedulesOnDay(guide, day).map((schedule) => (
                        <ScheduleChip key={schedule.id} schedule={schedule} conflict={conflictIds.has(schedule.id)} />
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
              {!guides.length ? (
                <tr>
                  <td colSpan={span + 1} className="orderListEmptyCell">Không có hướng dẫn viên phù hợp.</td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
