'use client';

import { FormEvent, useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';

type Row = { type: string; pattern: string; defaultPattern: string; isDefault: boolean; example: string };

export const ORDER_TYPE_LABELS: Record<string, string> = {
  FIT_TOUR: 'Tour FIT (ghép lẻ)',
  GIT_COMBO: 'Tour GIT / Combo',
  LANDTOUR: 'LandTour',
  HOTEL_BOOKING: 'Booking khách sạn',
  SINGLE_SERVICE: 'Dịch vụ lẻ',
  FLIGHT_ORDER: 'Vé máy bay',
  GROUP_FLIGHT: 'Vé máy bay đoàn',
  VISA_ORDER: 'Visa',
};

/** Same rendering as the API (order-codes.ts), for the live example next to each pattern. */
export function previewOrderCode(pattern: string, date = new Date()) {
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString();
  const parts: Record<string, string> = { YYYY: vn.slice(0, 4), YY: vn.slice(2, 4), MM: vn.slice(5, 7), DD: vn.slice(8, 10) };
  return pattern.trim()
    .replace(/\{(YYYY|YY|MM|DD)\}/g, (_, key: string) => parts[key])
    .replace(/\{SEQ([2-6]?)\}/, (_, width: string) => '1'.padStart(Number(width || 1), '0'));
}

export default function OrderCodeSettings() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    authFetch('/api/settings/order-codes', { cache: 'no-store', headers: authHeaders() })
      .then(async (response) => {
        const data = await response.json().catch(() => []);
        if (!response.ok) throw new Error(apiMessage(data));
        setRows(Array.isArray(data) ? data : []);
      })
      .catch((error: Error) => setMessage(`Không tải được cấu trúc mã đơn: ${error.message}`))
      .finally(() => setLoading(false));
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('Đang lưu...');
    try {
      const response = await authFetch('/api/settings/order-codes', { method: 'PUT', headers: authJsonHeaders(), body: JSON.stringify({ items: rows.map((row) => ({ type: row.type, pattern: row.pattern })) }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(apiMessage(data));
      setRows(Array.isArray(data) ? data : rows);
      setMessage('Đã lưu cấu trúc mã đơn. Đơn mới để trống mã sẽ dùng cấu trúc này.');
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
          <h2>Mã đơn hàng</h2>
          <span>Mã tự sinh khi tạo đơn mà để trống ô Mã hệ thống. Dùng {'{YYYY} {YY} {MM} {DD}'} (theo ngày khởi hành, không có thì ngày tạo) và {'{SEQ3}'} (số thứ tự 3 chữ số, tăng dần theo cùng tiền tố).</span>
        </div>
        <div className="fitTableWrap">
          <table className="fitTable orderCodeTable">
            <thead><tr><th>Loại đơn</th><th>Cấu trúc</th><th>Ví dụ hôm nay</th><th /></tr></thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.type}>
                  <td>{ORDER_TYPE_LABELS[row.type] ?? row.type}</td>
                  <td>
                    <input
                      value={row.pattern}
                      maxLength={60}
                      disabled={loading || busy}
                      aria-label={`Cấu trúc mã ${ORDER_TYPE_LABELS[row.type] ?? row.type}`}
                      onChange={(event) => setRows((current) => current.map((item, i) => (i === index ? { ...item, pattern: event.target.value } : item)))}
                    />
                  </td>
                  <td><code>{previewOrderCode(row.pattern || row.defaultPattern)}</code></td>
                  <td>
                    {row.pattern !== row.defaultPattern ? (
                      <button type="button" className="secondaryButton" disabled={busy} onClick={() => setRows((current) => current.map((item, i) => (i === index ? { ...item, pattern: item.defaultPattern } : item)))}>Về mặc định</button>
                    ) : <span className="mutedText">Mặc định</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <div className="hotelFormActions orderActions">
        <button type="submit" disabled={busy || loading}>{busy ? 'Đang lưu...' : 'Lưu mã đơn'}</button>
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
