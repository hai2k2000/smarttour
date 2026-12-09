'use client';
import { Paperclip, Plus, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';
import { StaffSelect } from '../StaffSelect';

type CustomerHit = { id: string; code: string; fullName: string; phone: string | null };

async function apiError(response: Response, fallback: string) {
  const data = await response.json().catch(() => null) as { message?: unknown } | null;
  const message = Array.isArray(data?.message) ? data?.message.join(', ') : data?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** TourKit: tạo cơ hội ngay trên Sale Pipeline, chọn khách CRM và đính kèm file. */
export default function CreateOpportunity({ stages, onCreated }: { stages: Array<{ key: string; label: string }>; onCreated: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [customer, setCustomer] = useState<CustomerHit | null>(null);
  const [form, setForm] = useState({ title: '', stage: 'NEW', value: 0, probability: 20, expectedCloseAt: '', owner: '', note: '' });
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const keyword = search.trim();
    if (customer || keyword.length < 2) { setHits([]); return; }
    let alive = true;
    const timer = setTimeout(() => {
      authFetch(`/api/customers?search=${encodeURIComponent(keyword)}&take=8`, { headers: authHeaders() })
        .then(async (response) => (response.ok ? response.json() : { rows: [] }))
        .then((data) => alive && setHits(Array.isArray(data?.rows) ? data.rows : []))
        .catch(() => undefined);
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [search, customer]);

  const set = (key: keyof typeof form, value: string | number) => setForm((current) => ({ ...current, [key]: value }));
  const reset = () => { setCustomer(null); setSearch(''); setFile(null); setError(''); setForm({ title: '', stage: 'NEW', value: 0, probability: 20, expectedCloseAt: '', owner: '', note: '' }); };

  async function save() {
    if (!customer) { setError('Chọn khách hàng trong CRM.'); return; }
    if (!form.title.trim()) { setError('Nhập tên cơ hội.'); return; }
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`/api/customers/${customer.id}/opportunities`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ ...form, title: form.title.trim(), expectedCloseAt: form.expectedCloseAt || undefined, owner: form.owner || undefined, note: form.note || undefined }) });
      if (!response.ok) throw new Error(await apiError(response, 'Không tạo được cơ hội.'));
      const data = await response.json();
      let fileNote = '';
      if (file && data?.createdOpportunityId) {
        const body = new FormData();
        body.append('file', file);
        const upload = await authFetch(`/api/customers/opportunities/${data.createdOpportunityId}/file`, { method: 'POST', headers: authHeaders(), body });
        fileNote = upload.ok ? ' kèm file' : ` (chưa đính kèm được file: ${await apiError(upload, 'lỗi tải file')})`;
      }
      onCreated(`Đã tạo cơ hội "${form.title.trim()}" cho ${customer.fullName}${fileNote}.`);
      reset();
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tạo được cơ hội.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) return <button type="button" onClick={() => setOpen(true)}><Plus size={16} /> Tạo cơ hội</button>;
  return <div className="modalOverlay" role="dialog" aria-modal="true" aria-label="Tạo cơ hội bán" onMouseDown={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
    <section className="modalPanel financeModalPanel">
      <header><h2>Tạo cơ hội bán</h2><button type="button" className="secondaryButton iconButton" aria-label="Đóng" onClick={() => setOpen(false)}><X size={16} /></button></header>
      {error ? <p className="formErrors" role="alert">{error}</p> : null}
      <div className="formGrid modalFormGrid">
        <label className="span2">Khách hàng (CRM)
          {customer ? <span className="opportunityCustomer"><strong>{customer.fullName}</strong> {customer.phone || ''} <button type="button" className="secondaryButton" onClick={() => { setCustomer(null); setSearch(''); }}>Đổi</button></span>
            : <input placeholder="Gõ tên hoặc số điện thoại (ít nhất 2 ký tự)" value={search} onChange={(event) => setSearch(event.target.value)} />}
          {!customer && hits.length ? <span className="opportunityHits">{hits.map((hit) => <button type="button" key={hit.id} className="secondaryButton" onClick={() => { setCustomer(hit); setHits([]); }}>{hit.fullName} · {hit.phone || hit.code}</button>)}</span> : null}
        </label>
        <label className="span2">Tên cơ hội<input maxLength={180} value={form.title} onChange={(event) => set('title', event.target.value)} placeholder="Tour Nhật Bản tháng 4, 20 khách" /></label>
        <label>Giai đoạn<select value={form.stage} onChange={(event) => set('stage', event.target.value)}>{stages.map((stage) => <option key={stage.key} value={stage.key}>{stage.label}</option>)}</select></label>
        <label>Giá trị (đ)<input type="number" min={0} value={form.value} onChange={(event) => set('value', Number(event.target.value) || 0)} /></label>
        <label>Xác suất (%)<input type="number" min={0} max={100} value={form.probability} onChange={(event) => set('probability', Number(event.target.value) || 0)} /></label>
        <label>Dự kiến chốt<input type="date" value={form.expectedCloseAt} onChange={(event) => set('expectedCloseAt', event.target.value)} /></label>
        <label>Người phụ trách<StaffSelect value={form.owner} onChange={(owner) => set('owner', owner)} emptyLabel="Chưa giao" /></label>
        <label><span><Paperclip size={14} /> File đính kèm</span><input type="file" onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)} /></label>
        <label className="span2">Ghi chú<textarea rows={3} value={form.note} onChange={(event) => set('note', event.target.value)} /></label>
      </div>
      <div className="modalActions"><button type="button" className="secondaryButton" onClick={() => setOpen(false)}>Hủy</button><button type="button" disabled={busy} onClick={() => void save()}>{busy ? 'Đang lưu...' : 'Tạo cơ hội'}</button></div>
    </section>
  </div>;
}
