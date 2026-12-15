'use client';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders } from '../authFetch';
import { orderRouteByType } from '../orders/order-config';
import { StaffSelect } from '../StaffSelect';

type Order = { id: string; systemCode: string; name: string; customerName?: string | null };
type Row = { id: string; label: string; amount: string; dueAt: string; status: string; level: string | null; overdueDays: number; owner: string | null; note: string | null; order: Order & {
type: string; customerPhone?: string | null; operatorOwner?: string | null } };
type Data = { rows: Row[]; summary: Record<string, number> };
type Props = { initialData: Data; canAdjust: boolean; canExport: boolean };
type FormValue = { orderId: string; label: string; amount: string; dueAt: string; owner: string; note: string };

const levelLabels: Record<string, string> = { SOS: 'SOS', LEVEL1: 'Mức 1', TODAY: 'Đến hạn hôm nay', SOON: 'Sắp đến hạn', ON_TIME: 'Trong hạn' };

const statusLabels: Record<string, string> = { WAITING: 'Chờ thu', REMINDED: 'Đã nhắc', PAID: 'Đã thu', CANCELLED: 'Đã huỷ' };

const money = (value: unknown) => Number(value || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 });

const dateOnly = (value: string) => value.slice(0, 10).split('-').reverse().join('/');

async function errorMessage(response: Response, fallback: string) {
  try {
    const body = (await response.json()) as { message?: string | string[] };
    return Array.isArray(body.message) ? body.message.join('; ') : body.message || fallback;
  } catch {
    return fallback;
  }
}


function ReminderForm({ value, editing, selectedOrder, onSelectOrder, onClearOrder, onChange, onSave, onCancel }: { value: FormValue; editing: boolean; selectedOrder: Order | null;
onSelectOrder: (order: Order) => void; onClearOrder: () => void; onChange: (key: keyof FormValue, value: string) => void; onSave: () => void;
onCancel: () => void }) {
  const [orderSearch, setOrderSearch] = useState('');

  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => { if (editing || orderSearch.trim().length < 2) { setOrders([]);
 return; } const timer = window.setTimeout(async () => { const response = await authFetch('/api/order-center?search=' + encodeURIComponent(orderSearch) + '&compact=true&take=20', { headers:
authHeaders() });
 if (response.ok) setOrders((await response.json()).rows || []); }, 300);
 return () => window.clearTimeout(timer); }, [orderSearch, editing]);



  return <section className="panel filterPanel">
<h2>{editing ? 'Sửa đợt thanh toán' : 'Thêm đợt thanh toán'}</h2>{editing ? <p>Đơn: {selectedOrder?.systemCode} — {selectedOrder?.name}</p> : <label>Tìm đơn<input value={orderSearch}
onChange={event =>
setOrderSearch(event.target.value)} />{orders.map(order => <button type="button" key={order.id} onClick={() => { onChange('orderId', order.id);
 onSelectOrder(order);
 setOrders([]);
 setOrderSearch(''); }}>{order.systemCode} — {order.name} — {order.customerName || '-'}</button>)}{selectedOrder ? <p>Đã chọn: {selectedOrder.systemCode} — {selectedOrder.name}<button
type="button"
onClick={() => { onChange('orderId', ''); onClearOrder(); }}>Bỏ chọn</button>
</p> : null}</label>}<label>Tên đợt<input value={value.label} onChange={event => onChange('label', event.target.value)} />
</label>
<label>Số tiền<input type="number" value={value.amount} onChange={event => onChange('amount', event.target.value)} />
</label>
<label>Hạn thu<input type="date" value={value.dueAt} onChange={event => onChange('dueAt', event.target.value)} />
</label>
<label>NV phụ trách<StaffSelect value={value.owner} onChange={next => onChange('owner', next)} />
</label>
<label>Ghi chú<input value={value.note} onChange={event => onChange('note', event.target.value)} />
</label>
<button type="button" disabled={!value.orderId || !value.label || !value.amount || !value.dueAt} onClick={onSave}>Lưu</button>
<button type="button" onClick={onCancel}>Huỷ</button>
</section>;
}

export default function PaymentRemindersClient({ initialData, canAdjust, canExport }: Props) {
  const [data, setData] = useState(initialData);
 const [status, setStatus] = useState('');
 const [owner, setOwner] = useState('');
 const [search, setSearch] = useState('');
 const [sla, setSla] = useState('3');
 const [level, setLevel] = useState('');
 const [message, setMessage] = useState('');
 const [loading, setLoading] = useState(false);
 const [formOpen, setFormOpen] = useState(false);
 const [editing, setEditing] = useState<Row | null>(null);
 const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
 const [form, setForm] = useState<FormValue>({ orderId: '', label: '', amount: '', dueAt: '', owner: '', note: '' });

  const updateForm = (key: keyof FormValue, value: string) => setForm(current => ({ ...current, [key]: value }));
  async function load() { setLoading(true); try { const params = new URLSearchParams({ take: '100', slaDays: sla });
 if (status) params.set('status', status);
 if (owner) params.set('owner', owner);
 if (search) params.set('search', search);
 if (level) params.set('level', level);
 const response = await authFetch('/api/payment-reminders?' + params, { headers: authHeaders() });
 if (!response.ok) throw new Error('Không tải được dữ liệu nhắc nợ.');
 setData(await response.json()); } catch (error) { setMessage(error instanceof Error ? error.message : 'Có lỗi xảy ra.'); } finally { setLoading(false); } }
  async function action(id: string, next: string) { setMessage('');
 const response = await authFetch('/api/payment-reminders/' + id, { method: 'PATCH', headers: { ...authHeaders(), 'Content-Type': 'application/json' },
body: JSON.stringify({ status: next }) });
 if (!response.ok) { setMessage(await errorMessage(response, 'Không cập nhật được đợt thanh toán.')); return; }
 const result = (await response.json()) as { receipt?: { receiptCode: string }; receiptError?: string };
 if (result.receipt) setMessage(`Đã ghi nhận đã thu và tạo phiếu thu nháp ${result.receipt.receiptCode}, chờ kế toán duyệt ở Tài chính.`);
 else if (result.receiptError) setMessage(`Đã ghi nhận đã thu nhưng chưa tạo được phiếu thu: ${result.receiptError}. Vui lòng lập phiếu thu ở Tài chính.`);
 await load(); }
  async function remove(row: Row) { if (!window.confirm('Xoá đợt thanh toán này?')) return;
 await authFetch('/api/payment-reminders/' + row.id, { method: 'DELETE', headers: authHeaders() });
 await load(); }
  async function save() { const response = await authFetch(editing ? '/api/payment-reminders/' + editing.id : '/api/payment-reminders', { method: editing ? 'PATCH' : 'POST', headers: {
...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
 if (!response.ok) { setMessage(await errorMessage(response, 'Không lưu được đợt thanh toán.'));
 return; } setMessage(''); setFormOpen(false);
 setEditing(null);
 await load(); }
  function edit(row: Row) { setEditing(row);
 setSelectedOrder({ id: row.order.id, systemCode: row.order.systemCode, name: row.order.name, customerName: row.order.customerName });
 setForm({ orderId: row.order.id, label: row.label, amount: String(row.amount), dueAt: row.dueAt.slice(0, 10), owner: row.owner || '', note: row.note || '' });
 setFormOpen(true); }
  async function exportCsv() { const response = await authFetch('/api/payment-reminders/export?take=500&slaDays=' + sla, { headers: authHeaders() });
 if (!response.ok) return;
 const link = document.createElement('a'); link.href = URL.createObjectURL(await response.blob()); link.download = 'smarttour-payment-reminders.csv'; link.click(); }
  return <div className="orderPage">
<section className="metrics orderMetrics">{['SOS', 'LEVEL1', 'TODAY', 'SOON'].map(key => <button className="metric" key={key} onClick={() => { setLevel(level === key ? '' : key); void
load(); }}><span>{levelLabels[key]}</span>
<strong>{data.summary[key] || 0}</strong>
</button>)}</section>
<section className="panel filterPanel">
<div className="filterGrid">
<label>SLA (ngày)<input type="number" value={sla} onChange={event => setSla(event.target.value)} />
</label>
<label>Trạng thái<select value={status} onChange={event => setStatus(event.target.value)}><option value="">Tất cả</option>{Object.entries(statusLabels).map(([key, label]) => <option
key={key} value={key}>{label}</option>)}</select>
</label>
<label>NV phụ trách<StaffSelect value={owner} onChange={setOwner} emptyLabel="Tất cả" />
</label>
<label>Tìm mã đơn, tên khách, SĐT<input value={search} onChange={event => setSearch(event.target.value)} />
</label>
</div>
<button onClick={() => void load()} disabled={loading}>Lọc</button>{canAdjust ? <button onClick={() => { setEditing(null);
 setForm({ orderId: '', label: '', amount: '', dueAt: '', owner: '', note: '' });
 setFormOpen(true); }}>Thêm đợt thanh toán</button> : null}{canExport ? <button onClick={() => void exportCsv()}>Xuất CSV</button> : null}<p>{message}</p>
</section>{formOpen ? <ReminderForm value={form} editing={Boolean(editing)} selectedOrder={selectedOrder} onSelectOrder={setSelectedOrder} onClearOrder={() => setSelectedOrder(null)}
onChange={updateForm} onSave={() => void save()} onCancel={() => setFormOpen(false)} /> : null}<section
className="panel listPanel">
<table className="fitTable">
<thead>
<tr>{['Mức', 'Khách hàng', 'Đơn hàng', 'Đợt', 'Số tiền', 'Hạn thu', 'Quá hạn', 'Trạng thái', 'NV phụ trách', 'Ghi chú', 'Thao tác'].map(title => <th key={title}>{title}</th>)}</tr>
</thead>
<tbody>{data.rows.map(row => <tr key={row.id}><td>{row.level ? levelLabels[row.level] : '-'}</td>
<td>{row.order.customerName || '-'}<br />{row.order.customerPhone || '-'}</td>
<td>{orderRouteByType[row.order.type] ? <a href={'/orders/' + orderRouteByType[row.order.type] + '?open=' + row.order.id}>{row.order.systemCode}</a> : row.order.systemCode}<br
/>{row.order.name}</td>
<td>{row.label}</td>
<td>{money(row.amount)}</td>
<td>{dateOnly(row.dueAt)}</td>
<td>{row.overdueDays}</td>
<td>{statusLabels[row.status] || row.status}</td>
<td>{row.owner || row.order.operatorOwner || '-'}</td>
<td>{row.note || '-'}</td>
<td>{canAdjust ? <><button onClick={() => void action(row.id, 'REMINDED')}>Đã nhắc</button>
{row.status !== 'PAID' ? <button onClick={() => {
 if (window.confirm(`Ghi nhận đã thu ${money(row.amount)} đ và tạo phiếu thu nháp?`)) void action(row.id, 'PAID'); }}>Đã thu</button> : null}
<button onClick={() => edit(row)}>Sửa</button>
<button onClick={() => void remove(row)}>Xoá</button>
</> : null}</td>
</tr>)}{data.rows.length === 0 ? <tr>
<td colSpan={11}>Không có đợt thanh toán phù hợp.</td>
</tr> : null}</tbody>
</table>
</section>
</div>;
}
