'use client';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';
import { orderTypeLabels } from '../customer-debts/CustomerDebtsClient';
import { StaffSelect } from '../StaffSelect';
async function errorMessage(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    return Array.isArray(body.message) ? body.message.join('; ') : body.message || fallback;
  } catch {
    return fallback;
  }
}
type Order = { id: string; type: string; systemCode: string; name: string; startDate?: string | null; endDate?: string | null };
type Row = { id: string; memberName: string; phone?: string | null; score?: number | null; comment?: string | null; channel?: string | null; careOwner?: string | null;

 status: string; order: Order };
type Data = { rows: Row[]; summary: { total: number; rated: number; pending: number; averageScore: number } };
type Props = { initialData: Data; canManage: boolean };
const statusLabels: Record<string, string> = { PENDING: 'Chưa đánh giá', RATED: 'Đã đánh giá' };
const date = (value?: string | null) => value ? new Date(value).toLocaleDateString('vi-VN') : '-';
type PickerProps = { selectedOrder: Order | null; onSelect: (order: Order) => void; onClear: () => void };
function OrderPicker({ selectedOrder, onSelect, onClear }: PickerProps) {
  const [search, setSearch] = useState(''); const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => { if (search.trim().length < 2) { setOrders([]); return; }
    const timer = window.setTimeout(async () => { const response = await authFetch(
      '/api/order-center?search=' + encodeURIComponent(search) + '&compact=true&take=20', { headers: authHeaders() });
      if (response.ok) setOrders((await response.json()).rows || []); }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);
  const select = (order: Order) => { onSelect(order); setOrders([]); setSearch(''); };
  return <div><input placeholder="Tìm mã đơn, tên tour" value={search}
    onChange={event => setSearch(event.target.value)} />
    {orders.map(order => <button type="button" key={order.id} onClick={() => select(order)}>
      {order.systemCode} — {order.name}
    </button>)}
    {selectedOrder ? <p>Đã chọn: {selectedOrder.systemCode} — {selectedOrder.name}
      <button type="button" onClick={onClear}>Bỏ chọn</button></p> : null}
  </div>;
}
type FormValue = { orderId: string; memberName: string; phone: string; score: number | null; channel: string; comment: string; careOwner: string };
type FormProps = { value: FormValue; editing: boolean; selectedOrder: Order | null; onChange: (key: keyof FormValue, value: string | number | null) => void;

 onSelect: (order: Order) => void; onClear: () => void; onSave: () => void; onCancel: () => void };
function FeedbackForm({ value, editing, selectedOrder, onChange, onSelect, onClear, onSave, onCancel }: FormProps) {
  const changeScore = (score: number) => onChange('score', value.score === score ? null : score);
  return <section className="panel filterPanel"><h2>{editing ? 'Sửa phản hồi' : 'Thêm phản hồi'}</h2>
    {editing ? <p>Đơn: {selectedOrder?.systemCode} — {selectedOrder?.name}</p> : <OrderPicker selectedOrder={selectedOrder} onSelect={onSelect} onClear={onClear} />}
    <label>Tên thành viên<input value={value.memberName} onChange={event => onChange('memberName', event.target.value)} />
</label>
    <label>SĐT<input value={value.phone} onChange={event => onChange('phone', event.target.value)} /></label>
    <label>Điểm { [1, 2, 3, 4, 5].map(score => <button type="button" key={score} onClick={() => changeScore(score)}>★</button>)}
</label>
    <label>Kênh<select value={value.channel} onChange={event => onChange('channel', event.target.value)}><option value="">Chọn kênh
</option><option>Điện thoại</option><option>Zalo</option><option>Trực tiếp</option><option>Khác</option></select></label>
    <label>Nhận xét<textarea value={value.comment} onChange={event => onChange('comment', event.target.value)} /></label>
    <label>NV chăm sóc<StaffSelect value={value.careOwner} onChange={next => onChange('careOwner', next)} /></label>
    <button onClick={onSave} disabled={!value.orderId || !value.memberName.trim()}>Lưu</button>
    <button onClick={onCancel}>Huỷ</button>
  </section>;
}
function BulkForm({ selectedOrder, onSelect, onClear, onDone }: PickerProps & { onDone: () => void }) {
  const [text, setText] = useState(''); const [message, setMessage] = useState(''); const [saving, setSaving] = useState(false);
  const save = async () => { const members = text.split('\n').map(line => line.trim()).filter(Boolean).map(line => { const [memberName, phone] = line.split(',');

 return { memberName: memberName.trim(), phone: phone?.trim() }; });
    if (!selectedOrder) { setMessage('Hãy chọn đơn hàng'); return; } if (members.length > 200) { setMessage('Tối đa 200 khách'); return; }
    setSaving(true);
    try {
      const response = await authFetch('/api/customer-feedback/bulk', {
        method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: selectedOrder.id, members }),
      });

      if (!response.ok) throw new Error(await errorMessage(response, 'Không thể nạp danh sách khách'));
      const result = (await response.json()) as { count: number; skipped?: number };
      setMessage('Đã nạp ' + result.count + ' khách' + (result.skipped ? `, bỏ qua ${result.skipped} khách đã có phản hồi hoặc bị trùng` : '')); onDone();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra'); } finally { setSaving(false); } };
  return <section className="panel filterPanel"><h2>Nạp danh sách khách</h2><OrderPicker selectedOrder={selectedOrder} onSelect={onSelect} onClear={onClear} />
    <textarea placeholder="Mỗi dòng: Tên, SĐT" value={text} onChange={event => setText(event.target.value)} />
    <button onClick={() => void save()} disabled={saving}>Nạp danh sách khách</button><p>{message}</p>
  </section>;
}
function ByOrderTable({ rows, onSelect }: { rows: Array<{ order?: Order; total: number; rated: number; pending: number; averageScore: number }>; onSelect: (id: string) => void }) {
  return <table className="fitTable"><thead><tr>{['Đơn/tour', 'Loại', 'Ngày CI–CO', 'Số khách', 'Đã đánh giá', 'Còn lại', 'Điểm TB'].map(title => <th key={title}>{title}
</th>)}</tr></thead>
    <tbody>{rows.map(row => <tr key={row.order?.id} onClick={() => row.order && onSelect(row.order.id)}><td>{row.order?.systemCode}<br />{row.order?.name}
</td><td>{row.order ? orderTypeLabels[row.order.type] || row.order.type : '-'}</td><td>{date(row.order?.startDate)} – {date(row.order?.endDate)}
</td><td>{row.total}</td><td>{row.rated}</td><td>{row.pending}</td><td>{row.averageScore.toFixed(1)} ★</td></tr>)}</tbody>
  </table>;
}
export default function CustomerFeedbackClient({ initialData, canManage }: Props) {
  const [data, setData] = useState(initialData); const [orders, setOrders] = useState<Array<{ order?: Order; total: number; rated: number; pending: number;

 averageScore: number }>>([]);
  const [tab, setTab] = useState<'customer' | 'order'>('customer'); const [status, setStatus] = useState(''); const [scoreMax, setScoreMax] = useState('');


  const [careOwner, setCareOwner] = useState(''); const [search, setSearch] = useState(''); const [orderId, setOrderId] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null); const [editing, setEditing] = useState<Row | null>(null); const [formOpen, setFormOpen] = useState(false);


  const [bulkOpen, setBulkOpen] = useState(false); const [loading, setLoading] = useState(false); const [message, setMessage] = useState('');
  const emptyForm: FormValue = { orderId: '', memberName: '', phone: '', score: null, channel: '', comment: '', careOwner: '' }; const [form, setForm] = useState(emptyForm);


  const load = async () => { setLoading(true); try { const query = new URLSearchParams({ take: '100' }); if (status) query.set('status', status); if (scoreMax) query.set('scoreMax', scoreMax);

 if (careOwner) query.set('careOwner', careOwner); if (search) query.set('search', search); if (orderId) query.set('orderId', orderId);
    const response = await authFetch('/api/customer-feedback?' + query, { headers: authHeaders() }); if (!response.ok) throw new Error('Không thể tải phản hồi khách hàng');

 setData(await response.json());
  } catch (error) { setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra'); } finally { setLoading(false); } };
  const loadOrders = async () => { setLoading(true); try { const query = new URLSearchParams({ take: '100' }); if (search) query.set('search', search);
    const response = await authFetch('/api/customer-feedback/by-order?' + query, { headers: authHeaders() }); if (!response.ok) throw new Error('Không thể tải theo tour');

 setOrders((await response.json()).rows || []);
  } catch (error) { setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra'); } finally { setLoading(false); } };
  const save = async () => {
    setLoading(true);
    try {
      const url = editing ? '/api/customer-feedback/' + editing.id : '/api/customer-feedback';
      const response = await authFetch(url, {
        method: editing ? 'PATCH' : 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });

    if (!response.ok) throw new Error(await errorMessage(response, 'Không thể lưu phản hồi')); setMessage(''); setFormOpen(false); setEditing(null); await load();
  } catch (error) { setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra'); } finally { setLoading(false); } };
  const claim = async (id: string) => {
    const response = await authFetch('/api/customer-feedback/' + id + '/claim', { method: 'PATCH', headers: authHeaders() });
    if (!response.ok) {
      setMessage('Không thể nhận phản hồi');
      return;
    }
    await load();
  };
  const remove = async (id: string) => {
    if (!window.confirm('Xoá phản hồi này?')) return;
    const response = await authFetch('/api/customer-feedback/' + id, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      setMessage('Không thể xoá phản hồi');
      return;
    }
    await load();
  };
  useEffect(() => { if (tab === 'order') void loadOrders(); }, [tab]);
  const openNew = () => { setEditing(null); setSelectedOrder(null); setForm(emptyForm); setFormOpen(true); };
  const openEdit = (row: Row) => {
    setEditing(row);
    setSelectedOrder(row.order);
    setForm({
      orderId: row.order.id,
      memberName: row.memberName,
      phone: row.phone || '',
      score: row.score || null,
      channel: row.channel || '',
      comment: row.comment || '',
      careOwner: row.careOwner || '',
    });
    setFormOpen(true);
  };
  const setField = (key: keyof FormValue, value: string | number | null) => setForm(current => ({ ...current, [key]: value }));
  const selectOrder = (order: Order) => { setSelectedOrder(order); setField('orderId', order.id); };
  const clearOrder = () => { setSelectedOrder(null); setField('orderId', ''); };
  const selectTour = (id: string) => { setOrderId(id); setTab('customer'); };
  const clearTourFilter = () => { setOrderId(''); setSelectedOrder(null); };
  const reload = () => void (tab === 'customer' ? load() : loadOrders());
  const closeBulk = () => { setBulkOpen(false); void load(); };
  const columns = ['Thành viên + SĐT', 'Đơn/tour', 'Ngày CO', 'Điểm', 'Nhận xét', 'Kênh', 'NV chăm sóc', 'Trạng thái', 'Thao tác'];
  return (
    <div className="orderPage">
      <section className="metrics orderMetrics">
        <div className="metric"><span>Tổng phản hồi</span><strong>{data.summary.total}</strong></div>
        <div className="metric"><span>Đã đánh giá</span><strong>{data.summary.rated}</strong></div>
        <div className="metric"><span>Chưa đánh giá</span><strong>{data.summary.pending}</strong></div>
        <div className="metric"><span>Điểm trung bình</span><strong>{data.summary.averageScore.toFixed(1)} ★</strong></div>
      </section>
      {canManage ? (
        <div>
          <button onClick={openNew}>Thêm phản hồi</button>
          <button onClick={() => setBulkOpen(true)}>Nạp danh sách khách</button>
        </div>
      ) : null}
      {formOpen ? (
        <FeedbackForm
          value={form}
          editing={Boolean(editing)}
          selectedOrder={selectedOrder}
          onChange={setField}
          onSelect={selectOrder}
          onClear={clearOrder}
          onSave={() => void save()}
          onCancel={() => setFormOpen(false)}
        />
      ) : null}
      {bulkOpen ? <BulkForm selectedOrder={selectedOrder} onSelect={selectOrder} onClear={clearOrder} onDone={closeBulk} /> : null}
      <section className="panel filterPanel">
        <button onClick={() => setTab('customer')}>Theo khách</button>
        <button onClick={() => setTab('order')}>Theo tour</button>
        {tab === 'customer' ? (
          <>
            <select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">Tất cả</option>
              <option value="PENDING">Chưa đánh giá</option>
              <option value="RATED">Đã đánh giá</option>
            </select>
            <select value={scoreMax} onChange={event => setScoreMax(event.target.value)}>
              <option value="">Điểm ≤</option>
              {[1, 2, 3, 4, 5].map(value => <option key={value}>{value}</option>)}
            </select>
            <StaffSelect value={careOwner} onChange={setCareOwner} emptyLabel="Mọi NV chăm sóc" />
          </>
        ) : null}
        <input placeholder="Tìm mã đơn, tên tour, thành viên" value={search} onChange={event => setSearch(event.target.value)} />
        <button onClick={reload} disabled={loading}>Lọc</button>
        {orderId ? (
          <span>
            Đang lọc đơn: {selectedOrder?.systemCode || orderId} <button onClick={clearTourFilter}>✕</button>
          </span>
        ) : null}
        <p>{message}</p>
      </section>
      {tab === 'order' ? (
        <section className="panel listPanel">
          <ByOrderTable rows={orders} onSelect={selectTour} />
        </section>
      ) : (
        <section className="panel listPanel">
          <table className="fitTable">
            <thead>
              <tr>{columns.map(title => <th key={title}>{title}</th>)}</tr>
            </thead>
            <tbody>
              {data.rows.map(row => {
                const route = orderRouteByType[row.order.type];
                return (
                  <tr key={row.id}>
                    <td>{row.memberName}<br />{row.phone || '-'}</td>
                    <td>
                      {route ? <a href={'/orders/' + route + '?open=' + row.order.id}>{row.order.systemCode}</a> : row.order.systemCode}
                      <br />
                      {row.order.name}
                    </td>
                    <td>{date(row.order.endDate)}</td>
                    <td className={row.score && row.score <= 2 ? 'dangerText' : ''}>{row.score ? '★'.repeat(row.score) : 'Chưa có'}</td>
                    <td>{row.comment || '-'}</td>
                    <td>{row.channel || '-'}</td>
                    <td>{row.careOwner || '-'}</td>
                    <td><span className="statusChip">{statusLabels[row.status] || row.status}</span></td>
                    <td>
                      {canManage && !row.careOwner ? <button onClick={() => void claim(row.id)}>Nhận</button> : null}
                      {canManage ? <button onClick={() => openEdit(row)}>{row.status === 'PENDING' ? 'Đánh giá' : 'Sửa'}</button> : null}
                      {canManage ? <button onClick={() => void remove(row.id)}>Xoá</button> : null}
                    </td>
                  </tr>
                );
              })}
              {!data.rows.length ? <tr><td colSpan={columns.length}>Chưa có phản hồi phù hợp.</td></tr> : null}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
