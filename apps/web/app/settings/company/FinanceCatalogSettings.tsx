'use client';

import { FormEvent, useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';
import { loadFinanceCatalog, type FinanceCatalogEntry, type FinanceCatalogKind } from '../../finance/financeCatalog';

const KIND_TITLES: Record<FinanceCatalogKind, string> = {
  RECEIPT_TYPE: 'Loại phiếu thu',
  PAYMENT_TYPE: 'Loại phiếu chi',
  PAYMENT_METHOD: 'Phương thức thanh toán',
};

/** TourKit "Cấu hình danh mục": rename receipt/payment types and payment methods, or stop offering them on new vouchers. */
export default function FinanceCatalogSettings() {
  const [rows, setRows] = useState<FinanceCatalogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    authFetch('/api/settings/finance-catalog', { cache: 'no-store', headers: authHeaders() })
      .then(async (response) => {
        const data = await response.json().catch(() => []);
        if (!response.ok) throw new Error(apiMessage(data));
        setRows(Array.isArray(data) ? data : []);
      })
      .catch((error: Error) => setMessage(`Không tải được danh mục: ${error.message}`))
      .finally(() => setLoading(false));
  }, []);

  function change(row: FinanceCatalogEntry, patch: Partial<FinanceCatalogEntry>) {
    setRows((current) => current.map((item) => (item.kind === row.kind && item.code === row.code ? { ...item, ...patch } : item)));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('Đang lưu...');
    try {
      const items = rows.map((row) => ({ kind: row.kind, code: row.code, label: row.label.trim() === row.defaultLabel ? null : row.label.trim() || null, active: row.active }));
      const response = await authFetch('/api/settings/finance-catalog', { method: 'PUT', headers: authJsonHeaders(), body: JSON.stringify({ items }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data));
      setRows(Array.isArray(data) ? data : rows);
      void loadFinanceCatalog(true);
      setMessage('Đã lưu danh mục tài chính.');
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
          <h2>Danh mục tài chính</h2>
          <span>Đổi tên loại phiếu và phương thức thanh toán theo cách công ty gọi; bỏ tick để không cho chọn ở phiếu mới (phiếu cũ giữ nguyên).</span>
        </div>
        <div className="financeCatalogGrid">
          {(Object.keys(KIND_TITLES) as FinanceCatalogKind[]).map((kind) => (
            <fieldset key={kind} className="orderTermBlock">
              <legend>{KIND_TITLES[kind]}</legend>
              {rows.filter((row) => row.kind === kind).map((row) => (
                <div key={row.code} className="financeCatalogRow">
                  <input
                    type="checkbox"
                    aria-label={`Dùng ${row.label}`}
                    checked={row.active}
                    disabled={loading || busy || row.locked}
                    title={row.locked ? 'Hệ thống dùng mục này tự động, chỉ đổi tên được' : undefined}
                    onChange={(event) => change(row, { active: event.target.checked })}
                  />
                  <input value={row.label} maxLength={80} disabled={loading || busy} placeholder={row.defaultLabel} onChange={(event) => change(row, { label: event.target.value })} />
                  <small>{row.label.trim() && row.label.trim() !== row.defaultLabel ? `Mặc định: ${row.defaultLabel}` : row.code}</small>
                </div>
              ))}
            </fieldset>
          ))}
        </div>
      </section>
      <div className="hotelFormActions orderActions">
        <button type="submit" disabled={busy || loading}>{busy ? 'Đang lưu...' : 'Lưu danh mục'}</button>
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
