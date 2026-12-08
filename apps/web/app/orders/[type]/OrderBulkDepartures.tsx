'use client';

import { CalendarRange } from 'lucide-react';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { authFetch, authJsonHeaders } from '../../authFetch';

const WEEKDAYS: Array<[number, string]> = [[1, 'T2'], [2, 'T3'], [3, 'T4'], [4, 'T5'], [5, 'T6'], [6, 'T7'], [0, 'CN']];
const MAX = 60;

/** Departure days between two dates on the chosen weekdays, same rule as the API (for the preview count). */
export function previewDepartureDates(fromDate: string, toDate: string, weekdays: number[]) {
  const parse = (value: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
  };
  const from = parse(fromDate);
  const to = parse(toDate);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to < from || (to - from) / 86_400_000 > 366) return [];
  const result: Date[] = [];
  for (let time = from; time <= to; time += 86_400_000) {
    const date = new Date(time);
    if (weekdays.includes(date.getUTCDay())) result.push(date);
  }
  return result;
}

type Result = { created: { id: string; systemCode: string; startDate: string }[]; skipped: string[] };

/** TourKit "tạo tour hàng loạt" for a saved FIT departure. */
export default function OrderBulkDepartures({ apiBase, typePath, orderId, disabled, onDone }: { apiBase: string; typePath: string; orderId: string; disabled: boolean; onDone(message: string): void }) {
  const [open, setOpen] = useState(false);
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [copyCosts, setCopyCosts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const dates = useMemo(() => previewDepartureDates(fromDate, toDate, weekdays), [fromDate, toDate, weekdays]);

  function toggle(day: number) {
    setWeekdays((current) => (current.includes(day) ? current.filter((entry) => entry !== day) : [...current, day]));
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/bulk-departures`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ fromDate, toDate, weekdays, copyCosts }) });
      const data = (await response.json().catch(() => null)) as (Result & { message?: string | string[] }) | null;
      if (!response.ok || !data) throw new Error(Array.isArray(data?.message) ? data?.message.join('; ') : data?.message || `HTTP ${response.status}`);
      setResult(data);
      onDone(`Đã tạo ${data.created.length} tour${data.skipped.length ? `, bỏ qua ${data.skipped.length} ngày đã có tour` : ''}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tạo được tour hàng loạt.');
    } finally {
      setBusy(false);
    }
  }

  const close = () => { setOpen(false); setResult(null); setError(''); };
  const dialog = open ? (
    <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Tạo tour hàng loạt">
      <div className="modalPanel orderFinanceDraftModal orderEmailModal">
        <header><div><h2>Tạo tour hàng loạt từ tour này</h2><span>Mỗi ngày khởi hành là một đơn FIT mới: giữ tổng chỗ, giá, lịch trình, khoảng cách ngày về và hạn nhận / đóng chỗ. Không chép thành viên, HDV, nhóm giữ chỗ.</span></div><button type="button" className="secondaryButton" onClick={close}>Đóng</button></header>
        {result ? (
          <div className="orderEmailHistory">
            <strong>Đã tạo {result.created.length} tour</strong>
            <ul>{result.created.map((row) => <li key={row.id}><a href={`/orders/${typePath}?open=${row.id}`}>{row.systemCode}</a> · {new Date(row.startDate).toLocaleDateString('vi-VN', { timeZone: 'UTC' })}</li>)}</ul>
            {result.skipped.length ? <p className="orderHoldGroupTotal">Bỏ qua (đã có tour hoặc trùng ngày tour mẫu): {result.skipped.join(', ')}</p> : null}
          </div>
        ) : (
          <>
            <div className="orderFinanceDraftGrid">
              <label>Từ ngày<input type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} /></label>
              <label>Đến ngày<input type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} /></label>
            </div>
            <div className="orderBulkWeekdays" role="group" aria-label="Thứ khởi hành">
              {WEEKDAYS.map(([day, label]) => (
                <label key={day} className="orderHoldGroupCheck"><input type="checkbox" checked={weekdays.includes(day)} onChange={() => toggle(day)} /> {label}</label>
              ))}
            </div>
            <label className="orderHoldGroupCheck orderBulkCopyCosts"><input type="checkbox" checked={copyCosts} onChange={(event) => setCopyCosts(event.target.checked)} /> Chép bảng dự toán và điều hành dịch vụ</label>
            <p className="orderHoldGroupTotal">{dates.length ? `Sẽ tạo ${dates.length} tour: ${dates.slice(0, 8).map((date) => date.toLocaleDateString('vi-VN', { timeZone: 'UTC' })).join(', ')}${dates.length > 8 ? '...' : ''}` : 'Chọn khoảng ngày và thứ khởi hành.'}{dates.length > MAX ? ` Tối đa ${MAX} tour mỗi lần.` : ''}</p>
          </>
        )}
        {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
        <div className="modalActions"><button type="button" className="secondaryButton" onClick={close}>{result ? 'Xong' : 'Bỏ qua'}</button>{result ? null : <button type="button" disabled={busy || !dates.length || dates.length > MAX} onClick={submit}>{busy ? 'Đang tạo...' : `Tạo ${dates.length || ''} tour`}</button>}</div>
      </div>
    </div>
  ) : null;

  return (
    <>
      <button type="button" className="secondaryButton" disabled={disabled} onClick={() => setOpen(true)} title="Tạo nhiều ngày khởi hành từ tour này"><CalendarRange size={17} /> Tạo hàng loạt</button>
      {dialog && typeof document !== 'undefined' ? createPortal(dialog, document.body) : null}
    </>
  );
}
