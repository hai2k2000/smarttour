'use client';

import { CalendarDays, Check, List, Loader2, Pencil, Plus, Save, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';
import { viStatus } from '../i18n';
import { StaffSelect } from '../StaffSelect';

type Customer = { id: string; code?: string | null; fullName: string; phone?: string | null; owner?: string | null };
type Row = { id: string; channel: string; status: string; result?: string | null; scheduledAt?: string | null; owner?: string | null; note?: string | null; customer: Customer };
type Summary = { today: number; overdue: number; upcoming: number };
type Filters = { search: string; status: string; owner: string; from: string; to: string };
type Form = { customer: Customer | null; channel: string; scheduledAt: string; owner: string; status: string; result: string; note: string };

const VN_OFFSET = 7 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const channelLabels: Record<string, string> = { PHONE: 'Điện thoại', ZALO: 'Zalo', SMS: 'Tin nhắn SMS', EMAIL: 'Email', FACEBOOK: 'Facebook', MEETING: 'Gặp trực tiếp' };
const statusOptions = [['PENDING', 'Chờ xử lý'], ['DONE', 'Hoàn tất'], ['CANCELLED', 'Đã hủy']];
const weekdays = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];
const emptyFilters: Filters = { search: '', status: '', owner: '', from: '', to: '' };
const emptyForm: Form = { customer: null, channel: 'PHONE', scheduledAt: '', owner: '', status: 'PENDING', result: '', note: '' };

const channelText = (value: string) => channelLabels[value] || value;
// Dates are shown and entered in Vietnam time, whatever the browser's time zone.
const vnDay = (time = Date.now()) => new Date(time + VN_OFFSET).toISOString().slice(0, 10);
const vnInput = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() + VN_OFFSET).toISOString().slice(0, 16) : '');
const vnTime = (iso?: string | null) => (iso ? new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' }) : 'Chưa hẹn giờ');
const vnClock = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });
const dayStart = (ymd: string) => `${ymd}T00:00:00.000+07:00`;
const dayEnd = (ymd: string) => `${ymd}T23:59:59.999+07:00`;
const addDays = (ymd: string, days: number) => new Date(Date.parse(ymd + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
const mondayOf = (ymd: string) => addDays(ymd, -((new Date(ymd + 'T00:00:00Z').getUTCDay() + 6) % 7));
const dayLabel = (ymd: string) => ymd.split('-').reverse().join('/');

async function errorText(response: Response, fallback: string) {
  try {
    const data = await response.json();
    const message = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    return message || fallback;
  } catch {
    return fallback;
  }
}

export default function CustomerCareClient({ initialRows, initialSummary, canManage }: { initialRows: Row[]; initialSummary: Summary; canManage: boolean }) {
  const [rows, setRows] = useState(initialRows);
  const [summary, setSummary] = useState(initialSummary);
  const [filters, setFilters] = useState(emptyFilters);
  const [mode, setMode] = useState<'list' | 'week'>('list');
  const [weekStart, setWeekStart] = useState(() => mondayOf(vnDay()));
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [saving, setSaving] = useState(false);

  const load = async (next: Filters = filters, range?: { from: string; to: string }) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ take: '500' });
      if (next.search.trim()) params.set('search', next.search.trim());
      if (next.status) params.set('status', next.status);
      if (next.owner.trim()) params.set('owner', next.owner.trim());
      const from = range?.from ?? (next.from ? dayStart(next.from) : '');
      const to = range?.to ?? (next.to ? dayEnd(next.to) : '');
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const [listResponse, summaryResponse] = await Promise.all([
        authFetch('/api/customers/care-tasks?' + params.toString(), { headers: authHeaders() }),
        authFetch('/api/customers/care-tasks/summary', { headers: authHeaders() }),
      ]);
      if (!listResponse.ok) throw new Error(await errorText(listResponse, 'Không tải được lịch hẹn.'));
      setRows(await listResponse.json());
      if (summaryResponse.ok) setSummary(await summaryResponse.json());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không tải được lịch hẹn.');
    } finally {
      setLoading(false);
    }
  };

  const reload = () => (mode === 'week' ? load(filters, { from: dayStart(weekStart), to: dayEnd(addDays(weekStart, 6)) }) : load());

  const applyFilters = (next: Filters) => {
    setFilters(next);
    setMode('list');
    setMessage('');
    void load(next);
  };

  const quick = (kind: 'today' | 'upcoming' | 'overdue') => {
    const today = vnDay();
    if (kind === 'today') applyFilters({ ...filters, status: '', from: today, to: today });
    if (kind === 'upcoming') applyFilters({ ...filters, status: 'PENDING', from: today, to: addDays(today, 7) });
    if (kind === 'overdue') applyFilters({ ...filters, status: 'PENDING', from: '', to: addDays(today, -1) });
  };

  const showWeek = (start: string) => {
    setMode('week');
    setWeekStart(start);
    void load(filters, { from: dayStart(start), to: dayEnd(addDays(start, 6)) });
  };

  const openForm = (row?: Row) => {
    setMessage('');
    setEditing(row || null);
    setCustomers([]);
    setCustomerSearch('');
    setForm(row
      ? { customer: row.customer, channel: row.channel, scheduledAt: vnInput(row.scheduledAt), owner: row.owner || '', status: row.status, result: row.result || '', note: row.note || '' }
      : emptyForm);
  };

  const formOpen = form !== null;
  useEffect(() => {
    const search = customerSearch.trim();
    if (!formOpen || editing || search.length < 2) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const response = await authFetch(`/api/customers?search=${encodeURIComponent(search)}&take=20`, { headers: authHeaders() });
      if (cancelled) return;
      if (!response.ok) {
        setMessage(await errorText(response, 'Không tìm được khách hàng.'));
        return;
      }
      const data = await response.json();
      const found: Customer[] = data.rows || data;
      setCustomers(found);
      setMessage(found.length ? '' : 'Không có khách hàng khớp "' + search + '".');
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [customerSearch, formOpen, editing]);

  const send = async (row: { id: string; customerId: string } | null, customerId: string, body: Record<string, unknown>) => {
    const path = row ? `/api/customers/${row.customerId}/care-tasks/${row.id}` : `/api/customers/${customerId}/care-tasks`;
    return authFetch(path, { method: row ? 'PATCH' : 'POST', headers: authJsonHeaders(), body: JSON.stringify(body) });
  };

  const save = async () => {
    if (!form?.customer) {
      setMessage('Chọn khách hàng trước khi lưu.');
      return;
    }
    setSaving(true);
    try {
      const body = {
        channel: form.channel,
        scheduledAt: form.scheduledAt ? form.scheduledAt + ':00+07:00' : '',
        owner: form.owner.trim(),
        status: form.status,
        result: form.result.trim(),
        note: form.note.trim(),
      };
      const response = await send(editing ? { id: editing.id, customerId: editing.customer.id } : null, form.customer.id, body);
      if (!response.ok) throw new Error(await errorText(response, 'Không lưu được lịch hẹn.'));
      setMessage(editing ? 'Đã cập nhật lịch hẹn với ' + form.customer.fullName + '.' : 'Đã thêm lịch hẹn với ' + form.customer.fullName + '.');
      setForm(null);
      setEditing(null);
      await reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không lưu được lịch hẹn.');
    } finally {
      setSaving(false);
    }
  };

  const complete = async (row: Row) => {
    const response = await send({ id: row.id, customerId: row.customer.id }, row.customer.id, { status: 'DONE' });
    if (!response.ok) {
      setMessage(await errorText(response, 'Không cập nhật được lịch hẹn.'));
      return;
    }
    setMessage('Đã hoàn tất lịch hẹn với ' + row.customer.fullName + '.');
    await reload();
  };

  const today = vnDay();
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Hôm nay</span><strong>{summary.today}</strong></div>
        <div className="metric"><span>Quá hạn chưa xử lý</span><strong>{summary.overdue}</strong></div>
        <div className="metric"><span>7 ngày tới</span><strong>{summary.upcoming}</strong></div>
      </section>

      <section className="panel filterPanel">
        <div className="filterGrid">
          <label>
            Tìm kiếm
            <input placeholder="Tên khách, SĐT, ghi chú" maxLength={100} value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} onKeyDown={(event) => event.key === 'Enter' && applyFilters(filters)} />
          </label>
          <label>
            Trạng thái
            <select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
              <option value="">Tất cả</option>
              {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            NV phụ trách
            <StaffSelect value={filters.owner} onChange={(owner) => setFilters({ ...filters, owner })} emptyLabel="Tất cả" />
          </label>
          <label>
            Từ ngày
            <input type="date" value={filters.from} onChange={(event) => setFilters({ ...filters, from: event.target.value })} />
          </label>
          <label>
            Đến ngày
            <input type="date" value={filters.to} onChange={(event) => setFilters({ ...filters, to: event.target.value })} />
          </label>
        </div>
        <div className="hotelFormActions orderActions">
          <button type="button" className="secondaryButton" onClick={() => applyFilters(emptyFilters)}>Xóa lọc</button>
          <button type="button" disabled={loading} onClick={() => applyFilters(filters)}>{loading ? <Loader2 size={17} /> : <Search size={17} />} Lọc</button>
          <button type="button" className="secondaryButton" onClick={() => quick('today')}>Hôm nay</button>
          <button type="button" className="secondaryButton" onClick={() => quick('upcoming')}>7 ngày tới</button>
          <button type="button" className="secondaryButton" onClick={() => quick('overdue')}>Quá hạn</button>
          <button type="button" className={mode === 'list' ? '' : 'secondaryButton'} onClick={() => applyFilters(filters)}><List size={17} /> Danh sách</button>
          <button type="button" className={mode === 'week' ? '' : 'secondaryButton'} onClick={() => showWeek(weekStart)}><CalendarDays size={17} /> Lịch tuần</button>
          {canManage ? <button type="button" onClick={() => openForm()}><Plus size={17} /> Thêm lịch hẹn</button> : null}
        </div>
        {message ? <p className="formMessage">{message}</p> : null}
      </section>

      {form ? (
        <section className="panel filterPanel">
          <h2>{editing ? 'Sửa lịch hẹn' : 'Thêm lịch hẹn'}</h2>
          <div className="filterGrid">
            {editing ? (
              <label>
                Khách hàng
                <input value={form.customer ? form.customer.fullName + (form.customer.phone ? ' - ' + form.customer.phone : '') : ''} disabled />
              </label>
            ) : (
              <>
                <label>
                  Tìm khách hàng
                  <input placeholder="Gõ ít nhất 2 ký tự: tên, SĐT hoặc mã khách" value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} />
                </label>
                <label>
                  Khách hàng
                  <select value={form.customer?.id || ''} onChange={(event) => { const customer = customers.find((item) => item.id === event.target.value) || null; setForm({ ...form, customer, owner: form.owner || customer?.owner || '' }); }}>
                    <option value="">{customers.length ? 'Chọn khách hàng' : 'Tìm khách hàng trước'}</option>
                    {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.fullName}{customer.phone ? ' - ' + customer.phone : ''}{customer.code ? ' (' + customer.code + ')' : ''}</option>)}
                  </select>
                </label>
              </>
            )}
            <label>
              Kênh
              <select value={form.channel} onChange={(event) => setForm({ ...form, channel: event.target.value })}>
                {Object.entries(channelLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                {channelLabels[form.channel] ? null : <option value={form.channel}>{form.channel}</option>}
              </select>
            </label>
            <label>
              Thời gian hẹn
              <input type="datetime-local" value={form.scheduledAt} onChange={(event) => setForm({ ...form, scheduledAt: event.target.value })} />
            </label>
            <label>
              NV phụ trách
              <StaffSelect value={form.owner} onChange={(owner) => setForm({ ...form, owner })} />
            </label>
            <label>
              Trạng thái
              <select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}>
                {statusOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <label>
              Nội dung
              <input maxLength={500} value={form.note} onChange={(event) => setForm({ ...form, note: event.target.value })} />
            </label>
            <label>
              Kết quả
              <input maxLength={500} value={form.result} onChange={(event) => setForm({ ...form, result: event.target.value })} />
            </label>
          </div>
          <div className="hotelFormActions orderActions">
            <button type="button" className="secondaryButton" disabled={saving} onClick={() => { setForm(null); setEditing(null); }}><X size={17} /> Hủy</button>
            <button type="button" disabled={saving || !form.customer} onClick={() => void save()}>{saving ? <Loader2 size={17} /> : <Save size={17} />} Lưu lịch hẹn</button>
          </div>
        </section>
      ) : null}

      {mode === 'list' ? (
        <section className="panel listPanel">
          <div className="fitTableWrap">
            <table className="fitTable compactListTable">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Khách hàng</th>
                  <th>Kênh</th>
                  <th>Nội dung</th>
                  <th>NV phụ trách</th>
                  <th>Trạng thái</th>
                  <th>Kết quả</th>
                  {canManage ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const overdue = row.status === 'PENDING' && !!row.scheduledAt && new Date(row.scheduledAt).getTime() < Date.now();
                  return (
                    <tr key={row.id}>
                      <td>{vnTime(row.scheduledAt)}{overdue ? <><br /><small className="statusPill">Quá hạn</small></> : null}</td>
                      <td><a href={`/customers?id=${row.customer.id}`}><strong>{row.customer.fullName}</strong></a><br /><small>{row.customer.phone || ''}</small></td>
                      <td>{channelText(row.channel)}</td>
                      <td>{row.note || ''}</td>
                      <td>{row.owner || ''}</td>
                      <td><span className="statusPill">{viStatus(row.status)}</span></td>
                      <td>{row.result || ''}</td>
                      {canManage ? (
                        <td>
                          <button type="button" className="secondaryButton" aria-label={'Sửa lịch hẹn với ' + row.customer.fullName} onClick={() => openForm(row)}><Pencil size={15} /></button>
                          {row.status === 'PENDING' ? <>{' '}<button type="button" className="secondaryButton" onClick={() => void complete(row)}><Check size={15} /> Hoàn tất</button></> : null}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
                {!rows.length ? <tr><td colSpan={canManage ? 8 : 7} className="orderListEmptyCell">{loading ? 'Đang tải…' : 'Không có lịch hẹn phù hợp.'}</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="panel listPanel">
          <div className="hotelFormActions orderActions">
            <button type="button" className="secondaryButton" onClick={() => showWeek(addDays(weekStart, -7))}>Tuần trước</button>
            <button type="button" className="secondaryButton" onClick={() => showWeek(mondayOf(today))}>Tuần này</button>
            <button type="button" className="secondaryButton" onClick={() => showWeek(addDays(weekStart, 7))}>Tuần sau</button>
            <span>{dayLabel(weekStart)} – {dayLabel(addDays(weekStart, 6))}</span>
          </div>
          <div className="fitTableWrap">
            <table className="fitTable compactListTable">
              <thead>
                <tr>{weekDays.map((day, index) => <th key={day}>{weekdays[index]}<br /><small>{dayLabel(day)}{day === today ? ' (hôm nay)' : ''}</small></th>)}</tr>
              </thead>
              <tbody>
                <tr>
                  {weekDays.map((day) => {
                    const items = rows.filter((row) => row.scheduledAt && vnDay(new Date(row.scheduledAt).getTime()) === day);
                    return (
                      <td key={day} style={{ verticalAlign: 'top' }}>
                        {items.map((row) => (
                          <div key={row.id}>
                            <strong>{vnClock(row.scheduledAt!)}</strong> {row.customer.fullName}
                            <br /><small>{channelText(row.channel)} · {viStatus(row.status)}</small>
                          </div>
                        ))}
                        {!items.length ? <small>Trống</small> : null}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
