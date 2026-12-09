'use client';
import { Mail, Send, X } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authJsonHeaders } from '../../authFetch';

/** Distinct valid guest emails in the (possibly unsaved) member list: what the server will send to once saved. */
export function memberEmailCount(members: Array<{ email?: string }> = []) {
  return new Set(members.map((row) => (row.email ?? '').trim().toLowerCase()).filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))).size;
}

/** TourKit "Gửi email đoàn": one email to every guest of the saved order, each sent separately. */
export default function OrderGroupEmail({ apiBase, typePath, orderId, orderName, members, dirty, onSent }: { apiBase: string; typePath: string; orderId: string | null; orderName: string; members: Array<{ email?: string }>; dirty: boolean; onSent: (message: string) => void }) {
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeCustomer, setIncludeCustomer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const count = memberEmailCount(members);

  async function send() {
    if (!orderId) return;
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/group-email`, { method: 'POST', headers: authJsonHeaders(), body: JSON.stringify({ subject: subject.trim(), message: message.trim(), includeCustomer }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(Array.isArray(data?.message) ? data.message.join('; ') : data?.message || `HTTP ${response.status}`);
      const failed: string[] = Array.isArray(data.failed) ? data.failed : [];
      onSent(failed.length ? `Đã gửi ${data.sent} email, lỗi ${failed.length}: ${failed.join(', ')}` : `Đã gửi email đoàn tới ${data.sent} người.`);
      setOpen(false);
      setMessage('');
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không gửi được email đoàn.');
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return <button type="button" className="secondaryButton" disabled={!orderId} title={orderId ? 'Gửi một email tới từng khách trong đoàn' : 'Lưu đơn trước khi gửi email đoàn'} onClick={() => { setSubject((current) => current || `Thông tin đoàn ${orderName}`.trim()); setOpen(true); }}><Mail size={16} /> Gửi email đoàn</button>;
  }
  return <section className="memberScanPanel" aria-label="Gửi email đoàn">
    <header><strong>Gửi email đoàn</strong><button type="button" className="iconButton" aria-label="Đóng" onClick={() => setOpen(false)}><X size={16} /></button></header>
    <p>Mỗi khách nhận một email riêng (không thấy địa chỉ của người khác). Danh sách lấy theo đơn đã lưu: hiện có {count} email thành viên.{dirty ? ' Đơn đang có thay đổi chưa lưu, hãy lưu trước để gửi đúng danh sách.' : ''}</p>
    {error ? <p className="formErrors" role="alert">{error}</p> : null}
    <div className="formGrid">
      <label className="span2">Tiêu đề<input maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
      <label className="span2">Nội dung<textarea rows={6} maxLength={10000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Ví dụ: Lịch tập trung, giấy tờ cần mang, số điện thoại HDV..." /></label>
      <label className="checkboxLabel"><input type="checkbox" checked={includeCustomer} onChange={(event) => setIncludeCustomer(event.target.checked)} /> Gửi cả người đặt tour</label>
    </div>
    <div className="modalActions"><button type="button" disabled={busy || !subject.trim() || !message.trim() || (!count && !includeCustomer)} onClick={() => void send()}><Send size={14} /> {busy ? 'Đang gửi...' : 'Gửi'}</button></div>
  </section>;
}
