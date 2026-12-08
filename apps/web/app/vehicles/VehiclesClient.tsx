'use client';
import { AlertTriangle, BarChart3, Bus, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardList, Loader2, Pencil, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';
import { usePermissions } from '../usePermissions';
import {
  busyVehicleIds,
  expiryLabels,
  formatTrip,
  fromLocalInput,
  money,
  scheduleStatusColors,
  scheduleStatusLabels,
  type ExpiryState,
} from './vehicle-view';

type Vehicle = {
  id: string;
  plateNumber: string;
  name: string | null;
  vehicleType: string | null;
  seats: number;
  ownership: string;
  ownerName: string | null;
  driverName: string | null;
  driverPhone: string | null;
  registrationExpiry: string | null;
  insuranceExpiry: string | null;
  isActive: boolean;
  note: string | null;
  expiry: { registration: ExpiryState; insurance: ExpiryState; worst: ExpiryState };
};

type Schedule = {
  id: string;
  vehicleId: string | null;
  vehicle: { id: string; plateNumber: string; name: string | null; seats: number } | null;
  order: { id: string; systemCode: string; tourCode: string | null; type: string; name: string } | null;
  /** The trip is tied to an order outside the viewer's branch or department. */
  orderHidden?: boolean;
  title: string;
  route: string | null;
  pickupPlace: string | null;
  startAt: string;
  endAt: string;
  passengers: number | null;
  driverName: string | null;
  driverPhone: string | null;
  revenue: number;
  cost: number;
  status: string;
  requestedById: string | null;
  requestedBy: string | null;
  approvedBy: string | null;
  rejectReason: string | null;
  note: string | null;
  clashIds: string[];
};

type ReportRow = {
  vehicleId: string;
  plateNumber: string;
  name: string | null;
  seats: number;
  ownership: string;
  trips: number;
  daysUsed: number;
  utilization: number;
  passengers: number;
  revenue: number;
  cost: number;
  profit: number;
};
type Report = { periodDays: number; rows: ReportRow[]; totals: { trips: number; daysUsed: number; revenue: number; cost: number; profit: number } };

type Tab = 'pending' | 'calendar' | 'fleet' | 'report';
const tabs: Array<[Tab, string, typeof Bus]> = [
  ['pending', 'Lịch xe chờ duyệt', ClipboardList],
  ['calendar', 'Lịch điều xe', CalendarDays],
  ['fleet', 'Kho xe', Bus],
  ['report', 'Báo cáo xe', BarChart3],
];

const emptyVehicle = { plateNumber: '', name: '', vehicleType: '', seats: '', ownership: 'OWNED', ownerName: '', driverName: '', driverPhone: '', registrationExpiry: '', insuranceExpiry: '', note: '', isActive: true };
const emptyRequest = { title: '', route: '', pickupPlace: '', startAt: '', endAt: '', passengers: '', orderCode: '', revenue: '', note: '' };
const weekdayShort = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

const day0 = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate());
const addDays = (value: Date, days: number) => new Date(value.getFullYear(), value.getMonth(), value.getDate() + days);
const isoDay = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
const dateText = (value: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN') : '-');

async function readError(response: Response, fallback: string) {
  try {
    const body = await response.json();
    return (Array.isArray(body.messages) ? body.messages[0] : body.message) || fallback;
  } catch {
    return fallback;
  }
}

function ExpiryBadge({ state, date }: { state: ExpiryState; date: string | null }) {
  const color = state === 'expired' ? '#b91c1c' : state === 'soon' ? '#b45309' : '#475569';
  return (
    <span style={{ color, fontWeight: state === 'expired' || state === 'soon' ? 600 : undefined }} title={expiryLabels[state]}>
      {state === 'expired' || state === 'soon' ? <AlertTriangle size={13} style={{ verticalAlign: -2, marginRight: 3 }} /> : null}
      {dateText(date)}
    </span>
  );
}

function StatusChip({ status }: { status: string }) {
  return <span className="vehicleStatusChip" style={{ background: scheduleStatusColors[status] || '#f3f4f6' }}>{scheduleStatusLabels[status] || status}</span>;
}

function OrderLink({ order, hidden }: { order: Schedule['order']; hidden?: boolean }) {
  if (hidden) return <span className="muted" title="Đơn hàng thuộc chi nhánh hoặc phòng ban khác">Đơn ngoài phạm vi</span>;
  if (!order) return null;
  const route = orderRouteByType[order.type];
  const label = order.tourCode || order.systemCode;
  return route ? <a href={`/orders/${route}?open=${order.id}`}>{label}</a> : <span>{label}</span>;
}

export default function VehiclesClient() {
  const { can, user, permissionsReady } = usePermissions();
  const [tab, setTab] = useState<Tab>('pending');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [pending, setPending] = useState<Schedule[]>([]);
  const [calendar, setCalendar] = useState<Schedule[]>([]);
  const [start, setStart] = useState(() => day0(new Date()));
  const span = 14;
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [vehicleForm, setVehicleForm] = useState<typeof emptyVehicle | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [requestForm, setRequestForm] = useState<typeof emptyRequest | null>(null);
  const [approval, setApproval] = useState<Record<string, { vehicleId: string; driverName: string; driverPhone: string; cost: string; reason: string }>>({});
  const [report, setReport] = useState<Report | null>(null);
  const [month, setMonth] = useState(() => isoDay(new Date()).slice(0, 7));

  const canManage = can('vehicle.manage');
  const canApprove = can('vehicle.approve');
  const canRequest = can('vehicle.request');

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get('tab') as Tab | null;
    if (requested && tabs.some(([key]) => key === requested)) setTab(requested);
  }, []);

  const openTab = (next: Tab) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url.toString());
  };

  const loadVehicles = useCallback(async () => {
    const response = await authFetch('/api/vehicles?state=all', { headers: authHeaders() });
    if (response.ok) setVehicles(await response.json());
  }, []);

  const loadPending = useCallback(async () => {
    const response = await authFetch('/api/vehicles/schedules?status=PENDING', { headers: authHeaders() });
    if (response.ok) setPending(await response.json());
  }, []);

  const loadCalendar = useCallback(async (from: Date) => {
    const query = new URLSearchParams({ from: from.toISOString(), to: addDays(from, span).toISOString() });
    const response = await authFetch('/api/vehicles/schedules?' + query.toString(), { headers: authHeaders() });
    if (response.ok) setCalendar(await response.json());
  }, []);

  const loadReport = useCallback(async (value: string) => {
    const [year, mon] = value.split('-').map(Number);
    const from = new Date(year, mon - 1, 1);
    const to = new Date(year, mon, 1);
    const query = new URLSearchParams({ from: from.toISOString(), to: to.toISOString() });
    const response = await authFetch('/api/vehicles/report?' + query.toString(), { headers: authHeaders() });
    if (response.ok) setReport(await response.json());
  }, []);

  useEffect(() => {
    if (!permissionsReady) return;
    void loadVehicles();
    void loadPending();
    void loadCalendar(start);
  }, [permissionsReady, loadVehicles, loadPending, loadCalendar, start]);

  useEffect(() => {
    if (tab === 'report') void loadReport(month);
  }, [tab, month, loadReport]);

  const activeVehicles = vehicles.filter((vehicle) => vehicle.isActive);
  const expiring = vehicles.filter((vehicle) => vehicle.isActive && (vehicle.expiry.worst === 'soon' || vehicle.expiry.worst === 'expired'));
  const days = useMemo(() => Array.from({ length: span }, (_, index) => addDays(start, index)), [start]);
  const unassigned = calendar.filter((row) => !row.vehicleId && row.status === 'PENDING');
  const clashCount = calendar.filter((row) => row.clashIds.length).length;

  async function send(key: string, url: string, body: unknown, method = 'POST') {
    setBusy(key);
    setMessage('');
    try {
      const response = await authFetch(url, { method, headers: authJsonHeaders(), body: JSON.stringify(body ?? {}) });
      if (!response.ok) {
        setMessage(await readError(response, 'Không lưu được'));
        return false;
      }
      await Promise.all([loadVehicles(), loadPending(), loadCalendar(start)]);
      return true;
    } finally {
      setBusy('');
    }
  }

  async function saveVehicle() {
    if (!vehicleForm) return;
    const body = {
      ...vehicleForm,
      seats: Number(vehicleForm.seats) || undefined,
      registrationExpiry: vehicleForm.registrationExpiry || null,
      insuranceExpiry: vehicleForm.insuranceExpiry || null,
    };
    const ok = await send('vehicle', editingId ? `/api/vehicles/${editingId}` : '/api/vehicles', body, editingId ? 'PATCH' : 'POST');
    if (ok) {
      setVehicleForm(null);
      setEditingId(null);
      setMessage(editingId ? 'Đã cập nhật xe.' : 'Đã thêm xe vào kho.');
    }
  }

  async function saveRequest() {
    if (!requestForm) return;
    const body = {
      ...requestForm,
      startAt: fromLocalInput(requestForm.startAt),
      endAt: fromLocalInput(requestForm.endAt),
      passengers: requestForm.passengers ? Number(requestForm.passengers) : undefined,
      revenue: requestForm.revenue ? Number(requestForm.revenue) : undefined,
    };
    if (await send('request', '/api/vehicles/schedules', body)) {
      setRequestForm(null);
      setMessage('Đã gửi yêu cầu xe, người duyệt đã nhận thông báo.');
    }
  }

  const approvalFor = (row: Schedule) => approval[row.id] || { vehicleId: '', driverName: '', driverPhone: '', cost: row.cost ? String(row.cost) : '', reason: '' };
  const setApprovalField = (row: Schedule, key: string, value: string) => setApproval((current) => ({ ...current, [row.id]: { ...approvalFor(row), [key]: value } }));

  function editVehicle(vehicle: Vehicle) {
    setEditingId(vehicle.id);
    setVehicleForm({
      plateNumber: vehicle.plateNumber,
      name: vehicle.name || '',
      vehicleType: vehicle.vehicleType || '',
      seats: String(vehicle.seats),
      ownership: vehicle.ownership,
      ownerName: vehicle.ownerName || '',
      driverName: vehicle.driverName || '',
      driverPhone: vehicle.driverPhone || '',
      registrationExpiry: vehicle.registrationExpiry ? vehicle.registrationExpiry.slice(0, 10) : '',
      insuranceExpiry: vehicle.insuranceExpiry ? vehicle.insuranceExpiry.slice(0, 10) : '',
      note: vehicle.note || '',
      isActive: vehicle.isActive,
    });
  }

  const tripsOn = (vehicleId: string, day: Date) => {
    const from = day.getTime();
    const to = addDays(day, 1).getTime();
    return calendar.filter((row) => row.vehicleId === vehicleId && row.status !== 'CANCELLED' && row.status !== 'REJECTED' && new Date(row.startAt).getTime() < to && new Date(row.endAt).getTime() > from);
  };
  const todayKey = isoDay(new Date());

  return (
    <div className="orderPage vehiclePage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Xe đang hoạt động</span><strong>{activeVehicles.length}</strong></div>
        <button type="button" className="metric" onClick={() => openTab('pending')}><span>Yêu cầu chờ duyệt</span><strong style={{ color: pending.length ? '#b45309' : '#0f172a' }}>{pending.length}</strong></button>
        <button type="button" className="metric" onClick={() => openTab('calendar')}><span>Trùng lịch xe (14 ngày)</span><strong style={{ color: clashCount ? '#dc2626' : '#0f172a' }}>{clashCount}</strong></button>
        <button type="button" className="metric" onClick={() => openTab('fleet')}><span>Sắp hết đăng kiểm / bảo hiểm</span><strong style={{ color: expiring.length ? '#b45309' : '#0f172a' }}>{expiring.length}</strong></button>
      </section>

      <div className="moduleTabs financeTabs">
        {tabs.map(([key, label, Icon]) => (
          <button key={key} type="button" className={tab === key ? 'active' : ''} onClick={() => openTab(key)}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      {message ? <p className="formMessage">{message}</p> : null}

      {tab === 'pending' ? (
        <section className="panel listPanel">
          <div className="sectionHeader">
            <h2>Yêu cầu xe chờ duyệt</h2>
            {canRequest ? <button type="button" onClick={() => setRequestForm(requestForm ? null : { ...emptyRequest })}><Plus size={16} /> Đặt xe</button> : null}
          </div>
          {requestForm ? (
            <div className="vehicleForm">
              <label className="wide">Nội dung chuyến *<input value={requestForm.title} placeholder="VD: Đón đoàn sân bay Tân Sơn Nhất" onChange={(e) => setRequestForm({ ...requestForm, title: e.target.value })} /></label>
              <label>Lộ trình<input value={requestForm.route} placeholder="TSN - Vũng Tàu - TSN" onChange={(e) => setRequestForm({ ...requestForm, route: e.target.value })} /></label>
              <label>Điểm đón<input value={requestForm.pickupPlace} onChange={(e) => setRequestForm({ ...requestForm, pickupPlace: e.target.value })} /></label>
              <label>Giờ đón *<input type="datetime-local" value={requestForm.startAt} onChange={(e) => setRequestForm({ ...requestForm, startAt: e.target.value })} /></label>
              <label>Giờ trả *<input type="datetime-local" value={requestForm.endAt} onChange={(e) => setRequestForm({ ...requestForm, endAt: e.target.value })} /></label>
              <label>Số khách<input type="number" min={1} value={requestForm.passengers} onChange={(e) => setRequestForm({ ...requestForm, passengers: e.target.value })} /></label>
              <label>Mã đơn / mã tour<input value={requestForm.orderCode} placeholder="Không bắt buộc" onChange={(e) => setRequestForm({ ...requestForm, orderCode: e.target.value })} /></label>
              <label>Doanh thu chuyến<input type="number" min={0} value={requestForm.revenue} onChange={(e) => setRequestForm({ ...requestForm, revenue: e.target.value })} /></label>
              <label className="wide">Ghi chú<input value={requestForm.note} onChange={(e) => setRequestForm({ ...requestForm, note: e.target.value })} /></label>
              <div className="hotelFormActions orderActions">
                <button type="button" className="secondaryButton" onClick={() => setRequestForm(null)}>Hủy</button>
                <button type="button" disabled={busy === 'request'} onClick={() => void saveRequest()}>{busy === 'request' ? <Loader2 size={16} /> : <Check size={16} />} Gửi yêu cầu</button>
              </div>
            </div>
          ) : null}
          <div className="fitTableWrap">
            <table className="fitTable compactListTable vehiclePendingTable">
              <thead>
                <tr><th>Chuyến</th><th>Thời gian</th><th>Khách</th><th>Đơn</th><th>Người đặt</th><th style={{ width: 260 }}>{canApprove ? 'Gán xe và duyệt' : 'Thao tác'}</th></tr>
              </thead>
              <tbody>
                {pending.map((row) => {
                  const form = approvalFor(row);
                  const taken = busyVehicleIds(row, calendar);
                  const options = activeVehicles.filter((vehicle) => !row.passengers || vehicle.seats >= row.passengers);
                  const mine = row.requestedById && row.requestedById === user?.id;
                  return (
                    <tr key={row.id}>
                      <td><strong>{row.title}</strong>{row.route ? <span>{row.route}</span> : null}{row.pickupPlace ? <span>Đón: {row.pickupPlace}</span> : null}{row.note ? <span>{row.note}</span> : null}</td>
                      <td>{new Date(row.startAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}<span>đến {new Date(row.endAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span></td>
                      <td>{row.passengers ?? '-'}</td>
                      <td><OrderLink order={row.order} hidden={row.orderHidden} /></td>
                      <td>{row.requestedBy || '-'}</td>
                      <td>
                        {canApprove ? (
                          <div className="vehicleApprove">
                            <select value={form.vehicleId} onChange={(e) => setApprovalField(row, 'vehicleId', e.target.value)} aria-label="Chọn xe">
                              <option value="">Chọn xe…</option>
                              {options.map((vehicle) => (
                                <option key={vehicle.id} value={vehicle.id} disabled={taken.has(vehicle.id)}>
                                  {vehicle.plateNumber} · {vehicle.seats} chỗ{vehicle.driverName ? ` · ${vehicle.driverName}` : ''}{taken.has(vehicle.id) ? ' (bận)' : ''}
                                </option>
                              ))}
                            </select>
                            <input placeholder="Tài xế (mặc định theo xe)" value={form.driverName} onChange={(e) => setApprovalField(row, 'driverName', e.target.value)} />
                            <input placeholder="SĐT tài xế" value={form.driverPhone} onChange={(e) => setApprovalField(row, 'driverPhone', e.target.value)} />
                            <input type="number" min={0} placeholder="Chi phí xe" value={form.cost} onChange={(e) => setApprovalField(row, 'cost', e.target.value)} />
                            <button type="button" disabled={!form.vehicleId || busy === row.id} onClick={() => void send(row.id, `/api/vehicles/schedules/${row.id}/approve`, { vehicleId: form.vehicleId, driverName: form.driverName || undefined, driverPhone: form.driverPhone || undefined, cost: form.cost ? Number(form.cost) : undefined })}><Check size={15} /> Duyệt</button>
                            <input placeholder="Lý do từ chối" value={form.reason} onChange={(e) => setApprovalField(row, 'reason', e.target.value)} />
                            <button type="button" className="secondaryButton" disabled={!form.reason.trim() || busy === row.id} onClick={() => void send(row.id, `/api/vehicles/schedules/${row.id}/reject`, { reason: form.reason })}><X size={15} /> Từ chối</button>
                          </div>
                        ) : null}
                        {!canApprove && (mine || canManage) ? <button type="button" className="secondaryButton" disabled={busy === row.id} onClick={() => void send(row.id, `/api/vehicles/schedules/${row.id}/cancel`, {})}>Hủy yêu cầu</button> : null}
                        {!canApprove && !mine && !canManage ? <span>Đang chờ duyệt</span> : null}
                      </td>
                    </tr>
                  );
                })}
                {!pending.length ? <tr><td colSpan={6} className="tableEmptyState">Không có yêu cầu xe nào đang chờ duyệt.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === 'calendar' ? (
        <section className="panel listPanel">
          <div className="sectionHeader">
            <h2>Lịch điều xe {start.toLocaleDateString('vi-VN')} – {addDays(start, span - 1).toLocaleDateString('vi-VN')}</h2>
            <div className="sectionActions">
              <button type="button" className="secondaryButton" onClick={() => setStart(addDays(start, -7))}><ChevronLeft size={16} /> Trước</button>
              <button type="button" className="secondaryButton" onClick={() => setStart(day0(new Date()))}>Hôm nay</button>
              <button type="button" className="secondaryButton" onClick={() => setStart(addDays(start, 7))}>Sau <ChevronRight size={16} /></button>
            </div>
          </div>
          {unassigned.length ? <p className="formMessage">{unassigned.length} yêu cầu trong khoảng này chưa có xe, xem ở tab Lịch xe chờ duyệt.</p> : null}
          <div className="fitTableWrap">
            <table className="fitTable compactListTable vehicleCalendar">
              <thead>
                <tr>
                  <th style={{ minWidth: 170 }}>Xe</th>
                  {days.map((day) => {
                    const key = isoDay(day);
                    const weekend = day.getDay() === 0 || day.getDay() === 6;
                    return <th key={key} style={{ minWidth: 76, background: key === todayKey ? '#dbeafe' : weekend ? '#f8fafc' : undefined }}>{weekdayShort[day.getDay()]}<br />{String(day.getDate()).padStart(2, '0')}/{String(day.getMonth() + 1).padStart(2, '0')}</th>;
                  })}
                </tr>
              </thead>
              <tbody>
                {activeVehicles.map((vehicle) => (
                  <tr key={vehicle.id}>
                    <td><strong>{vehicle.plateNumber}</strong><span>{vehicle.seats} chỗ{vehicle.name ? ` · ${vehicle.name}` : ''}</span></td>
                    {days.map((day) => (
                      <td key={isoDay(day)} style={{ verticalAlign: 'top' }}>
                        {tripsOn(vehicle.id, day).map((row) => (
                          <span
                            key={row.id}
                            className="vehicleTripChip"
                            title={[row.title, formatTrip(row.startAt, row.endAt), row.route || '', row.driverName ? `Tài xế: ${row.driverName} ${row.driverPhone || ''}` : '', row.clashIds.length ? 'Trùng lịch với chuyến khác của xe này' : ''].filter(Boolean).join('\n')}
                            style={{ background: scheduleStatusColors[row.status], border: row.clashIds.length ? '2px solid #dc2626' : undefined }}
                          >
                            {row.order?.tourCode || row.order?.systemCode || row.title}
                          </span>
                        ))}
                      </td>
                    ))}
                  </tr>
                ))}
                {!activeVehicles.length ? <tr><td colSpan={span + 1} className="tableEmptyState">Chưa có xe trong kho. Thêm xe ở tab Kho xe.</td></tr> : null}
              </tbody>
            </table>
          </div>
          <h3 className="vehicleSubheading">Các chuyến trong khoảng</h3>
          <div className="fitTableWrap">
            <table className="fitTable compactListTable">
              <thead><tr><th>Chuyến</th><th>Thời gian</th><th>Xe / tài xế</th><th>Đơn</th><th>Doanh thu</th><th>Chi phí</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
              <tbody>
                {calendar.filter((row) => row.status !== 'PENDING').map((row) => (
                  <tr key={row.id}>
                    <td><strong>{row.title}</strong>{row.route ? <span>{row.route}</span> : null}</td>
                    <td>{new Date(row.startAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}<span>đến {new Date(row.endAt).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}</span></td>
                    <td>{row.vehicle?.plateNumber || '-'}<span>{[row.driverName, row.driverPhone].filter(Boolean).join(' · ')}</span></td>
                    <td><OrderLink order={row.order} hidden={row.orderHidden} /></td>
                    <td style={{ whiteSpace: 'nowrap' }}>{money(row.revenue)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{money(row.cost)}</td>
                    <td><StatusChip status={row.status} />{row.rejectReason ? <span>{row.rejectReason}</span> : null}{row.clashIds.length ? <span style={{ color: '#dc2626' }}>Trùng lịch</span> : null}</td>
                    <td>
                      <div className="vehicleActions">
                      {row.status === 'APPROVED' && canManage ? <button type="button" className="secondaryButton" disabled={busy === row.id} onClick={() => void send(row.id, `/api/vehicles/schedules/${row.id}/complete`, {})}>Hoàn thành</button> : null}
                      {row.status === 'APPROVED' && (canManage || row.requestedById === user?.id) ? <button type="button" className="secondaryButton" disabled={busy === row.id} onClick={() => void send(row.id, `/api/vehicles/schedules/${row.id}/cancel`, {})}>Hủy chuyến</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
                {!calendar.some((row) => row.status !== 'PENDING') ? <tr><td colSpan={8} className="tableEmptyState">Chưa có chuyến nào trong khoảng này.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === 'fleet' ? (
        <section className="panel listPanel">
          <div className="sectionHeader">
            <h2>Kho xe</h2>
            {canManage ? <button type="button" onClick={() => { setEditingId(null); setVehicleForm(vehicleForm && !editingId ? null : { ...emptyVehicle }); }}><Plus size={16} /> Thêm xe</button> : null}
          </div>
          {vehicleForm ? (
            <div className="vehicleForm">
              <label>Biển số *<input value={vehicleForm.plateNumber} placeholder="51B-123.45" onChange={(e) => setVehicleForm({ ...vehicleForm, plateNumber: e.target.value })} /></label>
              <label>Tên xe<input value={vehicleForm.name} placeholder="Ford Transit" onChange={(e) => setVehicleForm({ ...vehicleForm, name: e.target.value })} /></label>
              <label>Loại xe<input value={vehicleForm.vehicleType} placeholder="16 chỗ" onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleType: e.target.value })} /></label>
              <label>Số chỗ *<input type="number" min={1} value={vehicleForm.seats} onChange={(e) => setVehicleForm({ ...vehicleForm, seats: e.target.value })} /></label>
              <label>Sở hữu<select value={vehicleForm.ownership} onChange={(e) => setVehicleForm({ ...vehicleForm, ownership: e.target.value })}><option value="OWNED">Xe công ty</option><option value="RENTED">Xe thuê dài hạn</option></select></label>
              <label>Chủ xe / nhà xe<input value={vehicleForm.ownerName} onChange={(e) => setVehicleForm({ ...vehicleForm, ownerName: e.target.value })} /></label>
              <label>Tài xế mặc định<input value={vehicleForm.driverName} onChange={(e) => setVehicleForm({ ...vehicleForm, driverName: e.target.value })} /></label>
              <label>SĐT tài xế<input value={vehicleForm.driverPhone} onChange={(e) => setVehicleForm({ ...vehicleForm, driverPhone: e.target.value })} /></label>
              <label>Hạn đăng kiểm<input type="date" value={vehicleForm.registrationExpiry} onChange={(e) => setVehicleForm({ ...vehicleForm, registrationExpiry: e.target.value })} /></label>
              <label>Hạn bảo hiểm<input type="date" value={vehicleForm.insuranceExpiry} onChange={(e) => setVehicleForm({ ...vehicleForm, insuranceExpiry: e.target.value })} /></label>
              <label className="wide">Ghi chú<input value={vehicleForm.note} onChange={(e) => setVehicleForm({ ...vehicleForm, note: e.target.value })} /></label>
              {editingId ? <label className="settingsCheckbox"><input type="checkbox" checked={vehicleForm.isActive} onChange={(e) => setVehicleForm({ ...vehicleForm, isActive: e.target.checked })} /> Đang hoạt động</label> : null}
              <div className="hotelFormActions orderActions">
                <button type="button" className="secondaryButton" onClick={() => { setVehicleForm(null); setEditingId(null); }}>Hủy</button>
                <button type="button" disabled={busy === 'vehicle'} onClick={() => void saveVehicle()}>{busy === 'vehicle' ? <Loader2 size={16} /> : <Check size={16} />} Lưu xe</button>
              </div>
            </div>
          ) : null}
          <div className="fitTableWrap">
            <table className="fitTable compactListTable">
              <thead><tr><th>Biển số</th><th>Xe</th><th>Số chỗ</th><th>Sở hữu</th><th>Tài xế</th><th>Đăng kiểm</th><th>Bảo hiểm</th><th>Trạng thái</th>{canManage ? <th /> : null}</tr></thead>
              <tbody>
                {vehicles.map((vehicle) => (
                  <tr key={vehicle.id} style={{ opacity: vehicle.isActive ? 1 : 0.55 }}>
                    <td><strong>{vehicle.plateNumber}</strong></td>
                    <td>{vehicle.name || '-'}<span>{vehicle.vehicleType || ''}</span></td>
                    <td>{vehicle.seats}</td>
                    <td>{vehicle.ownership === 'RENTED' ? 'Xe thuê' : 'Xe công ty'}<span>{vehicle.ownerName || ''}</span></td>
                    <td>{vehicle.driverName || '-'}<span>{vehicle.driverPhone || ''}</span></td>
                    <td><ExpiryBadge state={vehicle.expiry.registration} date={vehicle.registrationExpiry} /></td>
                    <td><ExpiryBadge state={vehicle.expiry.insurance} date={vehicle.insuranceExpiry} /></td>
                    <td>{vehicle.isActive ? 'Hoạt động' : 'Ngừng'}</td>
                    {canManage ? <td><button type="button" className="secondaryButton" onClick={() => editVehicle(vehicle)}><Pencil size={14} /> Sửa</button></td> : null}
                  </tr>
                ))}
                {!vehicles.length ? <tr><td colSpan={canManage ? 9 : 8} className="tableEmptyState">Chưa có xe nào. Xe thuê theo chuyến vẫn quản lý ở Nhà cung cấp vận chuyển.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {tab === 'report' ? (
        <section className="panel listPanel">
          <div className="sectionHeader">
            <h2>Báo cáo xe theo tháng</h2>
            <label className="vehicleMonth">Tháng<input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></label>
          </div>
          <p>Tính các chuyến đã duyệt và đã hoàn thành. Tỷ lệ sử dụng = số ngày xe chạy / {report?.periodDays ?? '-'} ngày trong tháng.</p>
          <div className="fitTableWrap">
            <table className="fitTable compactListTable">
              <thead><tr><th>Xe</th><th>Số chuyến</th><th>Ngày chạy</th><th>Tỷ lệ sử dụng</th><th>Lượt khách</th><th>Doanh thu</th><th>Chi phí</th><th>Lãi / lỗ</th></tr></thead>
              <tbody>
                {report?.rows.map((row) => (
                  <tr key={row.vehicleId}>
                    <td><strong>{row.plateNumber}</strong><span>{row.seats} chỗ{row.name ? ` · ${row.name}` : ''}</span></td>
                    <td>{row.trips}</td>
                    <td>{row.daysUsed}</td>
                    <td><div className="vehicleBar"><i style={{ width: `${Math.min(100, row.utilization)}%` }} /></div>{row.utilization}%</td>
                    <td>{row.passengers}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{money(row.revenue)}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{money(row.cost)}</td>
                    <td style={{ color: row.profit < 0 ? '#b91c1c' : undefined }}>{money(row.profit)}</td>
                  </tr>
                ))}
                {report && !report.rows.length ? <tr><td colSpan={8} className="tableEmptyState">Chưa có xe nào trong kho.</td></tr> : null}
              </tbody>
              {report?.rows.length ? (
                <tfoot>
                  <tr><th>Tổng</th><th>{report.totals.trips}</th><th>{report.totals.daysUsed}</th><th /><th /><th>{money(report.totals.revenue)}</th><th>{money(report.totals.cost)}</th><th>{money(report.totals.profit)}</th></tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
