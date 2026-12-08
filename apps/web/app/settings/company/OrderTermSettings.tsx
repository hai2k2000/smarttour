'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';
import { ORDER_TYPE_LABELS } from './OrderCodeSettings';

type Row = { type: string; language: 'VN' | 'EN'; terms: string; notes: string };

/** Default terms per order type and language; a new order of that type starts with them. */
export default function OrderTermSettings() {
  const [rows, setRows] = useState<Row[]>([]);
  const [type, setType] = useState('LANDTOUR');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const visible = useMemo(() => rows.filter((row) => row.type === type), [rows, type]);

  useEffect(() => {
    authFetch('/api/settings/order-terms', { cache: 'no-store', headers: authHeaders() })
      .then(async (response) => {
        const data = await response.json().catch(() => []);
        if (!response.ok) throw new Error(apiMessage(data));
        setRows(Array.isArray(data) ? data : []);
      })
      .catch((error: Error) => setMessage(`Không tải được điều khoản mặc định: ${error.message}`))
      .finally(() => setLoading(false));
  }, []);

  function change(language: string, key: 'terms' | 'notes', value: string) {
    setRows((current) => current.map((row) => (row.type === type && row.language === language ? { ...row, [key]: value } : row)));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('Đang lưu...');
    try {
      const response = await authFetch('/api/settings/order-terms', { method: 'PUT', headers: authJsonHeaders(), body: JSON.stringify({ items: visible }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data));
      setRows(Array.isArray(data) ? data : rows);
      setMessage(`Đã lưu điều khoản mặc định cho ${ORDER_TYPE_LABELS[type] ?? type}.`);
    } catch (error) {
      setMessage(`Chưa lưu được: ${error instanceof Error ? error.message : 'lỗi không xác định'}.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="orderPage" onSubmit={save}>
      <section className="panel">
        <div className="sectionHeader">
          <h2>Điều khoản mặc định theo loại đơn</h2>
          <span>Đơn mới của loại này tự điền sẵn điều khoản và lưu ý; vẫn sửa được trong từng đơn.</span>
        </div>
        <label className="orderTermTypePick">
          Loại đơn
          <select value={type} onChange={(event) => { setType(event.target.value); setMessage(''); }} disabled={loading || busy}>
            {Object.entries(ORDER_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="orderTermGrid">
          {visible.map((row) => (
            <fieldset key={row.language} className="orderTermBlock">
              <legend>{row.language === 'VN' ? 'Tiếng Việt' : 'Tiếng Anh'}</legend>
              <label>Điều khoản<textarea rows={8} maxLength={20000} value={row.terms} disabled={loading || busy} onChange={(event) => change(row.language, 'terms', event.target.value)} /></label>
              <label>Lưu ý<textarea rows={3} maxLength={5000} value={row.notes} disabled={loading || busy} onChange={(event) => change(row.language, 'notes', event.target.value)} /></label>
            </fieldset>
          ))}
        </div>
      </section>
      <div className="hotelFormActions orderActions">
        <button type="submit" disabled={busy || loading}>{busy ? 'Đang lưu...' : 'Lưu điều khoản'}</button>
        {message ? <span className="formMessage" role="status">{message}</span> : null}
      </div>
    </form>
  );
}

function apiMessage(data: unknown) {
  const message = data && typeof data === 'object' && 'message' in data ? (data as { message?: unknown }).message : '';
  if (Array.isArray(message)) return message.map(String).join(', ');
  return message ? String(message) : 'lỗi máy chủ';
}
