'use client';

import { Copy, Link2, Mail } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders } from '../../authFetch';

type SurveyLink = { path: string; url: string | null; sentAt: string | null; customerEmail: string | null; responses: number };

async function apiError(response: Response, fallback: string) {
  const data = await response.json().catch(() => null) as { message?: unknown } | null;
  const message = Array.isArray(data?.message) ? data?.message.join(', ') : data?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** "Link khảo sát" on the order's survey step: create/copy the customer link, or email it now. */
export default function OrderSurveyLink({ orderId, canManage }: { orderId: string; canManage: boolean }) {
  const [link, setLink] = useState<SurveyLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const fullUrl = link ? link.url || `${window.location.origin}${link.path}` : '';

  async function call(action: 'link' | 'send') {
    setBusy(true);
    setMessage('');
    try {
      const response = await authFetch(`/api/customer-feedback/surveys/${encodeURIComponent(orderId)}/${action}`, { method: 'POST', headers: authHeaders() });
      if (!response.ok) throw new Error(await apiError(response, action === 'send' ? 'Chưa gửi được email khảo sát.' : 'Chưa tạo được link khảo sát.'));
      const data = await response.json() as SurveyLink;
      setLink(data);
      if (action === 'send') setMessage(`Đã gửi link khảo sát tới ${data.customerEmail}.`);
    } catch (caught) {
      setMessage(caught instanceof Error ? caught.message : 'Có lỗi xảy ra.');
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!fullUrl) return;
    await navigator.clipboard?.writeText(fullUrl).catch(() => undefined);
    setMessage('Đã chép link khảo sát.');
  }

  return (
    <fieldset className="orderSurveyLink">
      <legend>Link khảo sát cho khách</legend>
      <p className="muted">Khách mở link để chấm sao chuyến đi và từng dịch vụ (dùng các câu hỏi bên dưới). Kết quả vào mục Chăm sóc khách hàng / Đánh giá dịch vụ.</p>
      <div className="orderSurveyActions">
        {link ? <input readOnly value={fullUrl} aria-label="Link khảo sát" onFocus={(event) => event.currentTarget.select()} /> : null}
        {link
          ? <button type="button" className="secondaryButton" onClick={copy}><Copy size={15} /> Chép link</button>
          : <button type="button" className="secondaryButton" disabled={busy || !canManage} onClick={() => call('link')}><Link2 size={15} /> Tạo link khảo sát</button>}
        <button type="button" className="secondaryButton" disabled={busy || !canManage} onClick={() => call('send')}><Mail size={15} /> Gửi email cho khách</button>
      </div>
      {link ? <p className="muted">{link.responses} phản hồi{link.sentAt ? ` · đã gửi email lúc ${new Date(link.sentAt).toLocaleString('vi-VN')}` : ' · chưa gửi email'}</p> : null}
      {message ? <p className="muted" role="status">{message}</p> : null}
    </fieldset>
  );
}
