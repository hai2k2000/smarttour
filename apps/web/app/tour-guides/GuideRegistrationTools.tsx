'use client';

import { Check, Copy, Link2, Loader2, RefreshCcw, Unlink, X } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../authFetch';

export type GuideDocumentAlert = { label: string; expiredDate: string; expired: boolean; daysLeft: number };

export function guideRegistrationUrl(origin: string, token: string) {
  return `${origin.replace(/\/+$/, '')}/dang-ky-hdv/${encodeURIComponent(token)}`;
}

/** One line per expired / soon-to-expire card or passport, for the guide list. */
export function guideDocumentAlertText(alert: GuideDocumentAlert) {
  const date = new Date(alert.expiredDate).toLocaleDateString('vi-VN', { timeZone: 'UTC' });
  return alert.expired ? `${alert.label} hết hạn ${date}` : `${alert.label} hết hạn ${date} (còn ${alert.daysLeft} ngày)`;
}

async function errorText(response: Response, fallback: string) {
  try {
    const body = await response.json();
    const raw = Array.isArray(body?.message) ? body.message.join('; ') : body?.message;
    return raw || fallback;
  } catch {
    return fallback;
  }
}

/** "Link đăng ký online" button + dialog: show, copy, renew or turn off the public guide sign-up link. */
export function GuideRegistrationLinkButton({ apiBase, disabled }: { apiBase: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const url = token && typeof window !== 'undefined' ? guideRegistrationUrl(window.location.origin, token) : '';

  async function call(method: 'GET' | 'POST' | 'DELETE', done: string) {
    setBusy(true);
    setNote('');
    try {
      const response = await authFetch(`${apiBase}/api/tour-guides/registration-link`, { method, cache: 'no-store', headers: method === 'GET' ? authHeaders() : authJsonHeaders() });
      if (!response.ok) throw new Error(await errorText(response, 'Không xử lý được link đăng ký'));
      const data = await response.json();
      setToken(data?.token ?? null);
      setNote(done);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'Không xử lý được link đăng ký');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setNote('Đã chép link.');
    } catch {
      setNote('Không chép được, hãy bôi đen link để chép.');
    }
  }

  return (
    <>
      <button type="button" className="secondaryButton iconTextButton" disabled={disabled} onClick={() => { setOpen(true); void call('GET', ''); }}>
        <Link2 size={16} /> Link đăng ký online
      </button>
      {open ? (
        <div className="modalOverlay" role="dialog" aria-modal="true" aria-label="Link đăng ký hướng dẫn viên">
          <div className="modalPanel">
            <section className="panel">
              <div className="sectionHeader">
                <h2>Link đăng ký hướng dẫn viên</h2>
                <span>HDV tự điền hồ sơ qua link; hồ sơ vào danh sách ở trạng thái Chờ duyệt.</span>
              </div>
              {busy ? <div className="loadingBar" /> : null}
              {token ? (
                <div className="guideRegistrationLink">
                  <input readOnly value={url} onFocus={(event) => event.currentTarget.select()} aria-label="Link đăng ký" />
                  <button type="button" className="secondaryButton iconTextButton" onClick={() => void copy()} disabled={busy}><Copy size={15} /> Chép</button>
                </div>
              ) : (
                <p className="mutedText">{busy ? 'Đang tải...' : 'Link đang tắt. Tạo link để gửi cho hướng dẫn viên.'}</p>
              )}
              {note ? <p className="mutedText" role="status">{note}</p> : null}
              <div className="hotelFormActions">
                <button type="button" onClick={() => void call('POST', token ? 'Đã tạo link mới, link cũ không còn dùng được.' : 'Đã tạo link.')} disabled={busy}>
                  {busy ? <Loader2 size={16} /> : <RefreshCcw size={16} />} {token ? 'Tạo link mới' : 'Tạo link'}
                </button>
                {token ? <button type="button" className="secondaryButton iconTextButton" onClick={() => void call('DELETE', 'Đã tắt link.')} disabled={busy}><Unlink size={16} /> Tắt link</button> : null}
                <button type="button" className="dangerButton" onClick={() => setOpen(false)} disabled={busy}><X size={16} /> Đóng</button>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Approve / reject buttons for a guide who signed up online (status PENDING). */
export function GuideApprovalButtons({ apiBase, guideId, guideName, onDone }: { apiBase: string; guideId: string; guideName: string; onDone(message: string): void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function decide(decision: 'APPROVE' | 'REJECT') {
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${apiBase}/api/tour-guides/${guideId}/approval`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ decision, reason: reason.trim() || undefined }) });
      if (!response.ok) throw new Error(await errorText(response, 'Không duyệt được hồ sơ'));
      setRejecting(false);
      onDone(decision === 'APPROVE' ? `Đã duyệt hồ sơ ${guideName}.` : `Đã từ chối hồ sơ ${guideName}.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không duyệt được hồ sơ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="iconTextButton" disabled={busy} onClick={() => void decide('APPROVE')}>{busy && !rejecting ? <Loader2 size={15} /> : <Check size={15} />} Duyệt</button>
      <button type="button" className="secondaryButton iconTextButton" disabled={busy} onClick={() => { setReason(''); setError(''); setRejecting(true); }}><X size={15} /> Từ chối</button>
      {error && !rejecting ? <span className="mutedText" role="alert">{error}</span> : null}
      {rejecting ? (
        <div className="modalOverlay" role="dialog" aria-modal="true" aria-label="Từ chối hồ sơ">
          <div className="modalPanel">
            <section className="panel">
              <div className="sectionHeader"><h2>Từ chối hồ sơ {guideName}</h2><span>Hồ sơ sẽ bị gỡ khỏi danh sách; lý do được lưu trong ghi chú.</span></div>
              <label className="orderFieldBlock">Lý do<textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} maxLength={500} /></label>
              {error ? <p className="mutedText" role="alert">{error}</p> : null}
              <div className="hotelFormActions">
                <button type="button" className="dangerButton" disabled={busy || !reason.trim()} onClick={() => void decide('REJECT')}>{busy ? <Loader2 size={15} /> : <X size={15} />} Từ chối</button>
                <button type="button" className="secondaryButton" disabled={busy} onClick={() => setRejecting(false)}>Hủy</button>
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </>
  );
}
