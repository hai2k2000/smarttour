'use client';

import { BadgePercent } from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { authFetch, authJsonHeaders } from '../../authFetch';

type Mode = 'SET' | 'PERCENT' | 'AMOUNT';
type Change = { id: string; systemCode: string; startDate: string | null; before: number | null; after: number | null };
type Result = { dryRun: boolean; matched: number; changed: Change[]; skipped: string[] };

const money = (value: number | null) => (value === null ? 'Liên hệ' : `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(value)} đ`);
const day = (value: string | null) => (value ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'UTC' }) : '');

/** TourKit "chỉnh giá hàng loạt": change the public price of every departure of this FIT tour in a date range. */
export default function OrderBulkPrice({ apiBase, typePath, orderId, disabled, onDone }: { apiBase: string; typePath: string; orderId: string; disabled: boolean; onDone(message: string): void }) {
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [mode, setMode] = useState<Mode>('PERCENT');
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Result | null>(null);
  const [done, setDone] = useState(false);
  const ready = Boolean(fromDate && toDate && value.trim() !== '' && Number.isFinite(Number(value)));

  async function run(dryRun: boolean) {
    if (busy || !ready) return;
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/bulk-public-price`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ fromDate, toDate, mode, value: Number(value), dryRun }) });
      const data = (await response.json().catch(() => null)) as (Result & { message?: string | string[] }) | null;
      if (!response.ok || !data) throw new Error(Array.isArray(data?.message) ? data?.message.join('; ') : data?.message || `HTTP ${response.status}`);
      setPreview(data);
      if (!dryRun) {
        setDone(true);
        onDone(`Đã đổi giá ${data.changed.length} ngày khởi hành.`);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không chỉnh được giá.');
    } finally {
      setBusy(false);
    }
  }

  const reset = () => { setPreview(null); setDone(false); setError(''); };
  const close = () => { setOpen(false); reset(); };
  const dialog = open ? (
    <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Chỉnh giá hàng loạt">
      <div className="modalPanel orderFinanceDraftModal orderEmailModal">
        <header><div><h2>Chỉnh giá hàng loạt</h2><span>Đổi giá công bố của mọi ngày khởi hành cùng tour này trong khoảng ngày. Giá đã chốt với khách trong các nhóm giữ chỗ không đổi.</span></div></header>
        <div className="orderFinanceDraftGrid">
          <label>Khởi hành từ<input type="date" value={fromDate} disabled={done} onChange={(event) => { setFromDate(event.target.value); reset(); }} /></label>
          <label>Đến ngày<input type="date" value={toDate} disabled={done} onChange={(event) => { setToDate(event.target.value); reset(); }} /></label>
          <label>Cách chỉnh
            <select value={mode} disabled={done} onChange={(event) => { setMode(event.target.value as Mode); reset(); }}>
              <option value="PERCENT">Tăng / giảm theo %</option>
              <option value="AMOUNT">Tăng / giảm số tiền</option>
              <option value="SET">Đặt giá mới</option>
            </select>
          </label>
          <label>{mode === 'PERCENT' ? 'Phần trăm (âm là giảm)' : mode === 'AMOUNT' ? 'Số tiền (âm là giảm)' : 'Giá mới (đ)'}<input type="number" value={value} disabled={done} onChange={(event) => { setValue(event.target.value); reset(); }} /></label>
        </div>
        {preview ? (
          <div className="orderEmailHistory">
            <strong>{done ? 'Đã đổi giá' : 'Sẽ đổi giá'} {preview.changed.length} / {preview.matched} ngày khởi hành</strong>
            <ul>{preview.changed.slice(0, 40).map((row) => <li key={row.id}>{row.systemCode} · {day(row.startDate)}: {money(row.before)} → {money(row.after)}</li>)}</ul>
            {preview.changed.length > 40 ? <p className="orderHoldGroupTotal">và {preview.changed.length - 40} ngày khác</p> : null}
            {preview.skipped.length ? <p className="orderHoldGroupTotal">Bỏ qua vì chưa có giá công bố (dùng Đặt giá mới): {preview.skipped.join(', ')}</p> : null}
          </div>
        ) : <p className="orderHoldGroupTotal">Bấm Xem trước để thấy giá cũ và giá mới của từng ngày trước khi áp dụng.</p>}
        {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
        <div className="modalActions">
          <button type="button" className="secondaryButton" onClick={close}>{done ? 'Xong' : 'Bỏ qua'}</button>
          {done ? null : <button type="button" className="secondaryButton" disabled={busy || !ready} onClick={() => void run(true)}>Xem trước</button>}
          {done ? null : <button type="button" disabled={busy || !preview || !preview.changed.length} onClick={() => void run(false)}>{busy ? 'Đang xử lý…' : `Áp dụng cho ${preview?.changed.length ?? 0} ngày`}</button>}
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button type="button" className="secondaryButton" disabled={disabled} onClick={() => setOpen(true)}><BadgePercent size={15} /> Chỉnh giá hàng loạt</button>
      {dialog && typeof document !== 'undefined' ? createPortal(dialog, document.body) : null}
    </>
  );
}
