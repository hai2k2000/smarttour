'use client';

import { useEffect, useState } from 'react';
import { type EmailTemplate, fillEmailTemplate } from '../../settings/company/EmailTemplateSettings';
import { createPortal } from 'react-dom';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';
import {
  orderSuppliers,
  orderTourDocumentFileName,
  orderTourDocumentHtml,
  type OrderTourDocumentKind,
  type OrderTourDocumentsModel,
} from './order-tour-documents';

type EmailHistoryRow = {
  id: string;
  documentKind: string | null;
  toEmails: string[];
  ccEmails: string[];
  subject: string;
  status: 'SENT' | 'FAILED';
  error: string | null;
  sentByName: string | null;
  createdAt: string;
};

type Props = {
  apiBase: string;
  typePath: string;
  orderId: string;
  kind: OrderTourDocumentKind;
  label: string;
  holdGroupId?: string;
  /** Supplier booking request: which supplier on the order it is for. */
  supplierId?: string;
  onClose(): void;
  onSent(message: string): void;
};

async function apiError(response: Response) {
  const data = (await response.json().catch(() => null)) as { message?: string | string[] } | null;
  const message = Array.isArray(data?.message) ? data.message.join('; ') : data?.message;
  return message || `HTTP ${response.status}`;
}

export function splitEmails(value: string) {
  return value
    .split(/[,;\s]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** Recipients suggested for a document: the group contact for a hold confirmation, else the order customer. */
export function suggestedRecipients(model: OrderTourDocumentsModel, kind: OrderTourDocumentKind, holdGroupId?: string, supplierId?: string) {
  if (kind === 'supplier-booking') {
    const emails = orderSuppliers(model).filter((supplier) => !supplierId || supplier.id === supplierId).map((supplier) => supplier.email).filter((email): email is string => Boolean(email));
    return Array.from(new Set(emails));
  }
  if (kind === 'hold-confirmation') {
    const groups = (model.holdGroups ?? []).filter((group) => (holdGroupId ? group.id === holdGroupId : ['HOLDING', 'DEPOSITED', 'CONFIRMED'].includes(group.status)));
    const emails = groups.map((group) => group.contactEmail).filter((email): email is string => Boolean(email));
    if (emails.length) return Array.from(new Set(emails));
  }
  return model.order.customerEmail ? [model.order.customerEmail] : [];
}

const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

/** Emails one tour document as a Word attachment (rendered from the saved order) and shows the send history. */
export default function OrderEmailDialog({ apiBase, typePath, orderId, kind, label, holdGroupId, supplierId, onClose, onSent }: Props) {
  const [model, setModel] = useState<OrderTourDocumentsModel | null>(null);
  const [configured, setConfigured] = useState(true);
  const [history, setHistory] = useState<EmailHistoryRow[]>([]);
  const [to, setTo] = useState('');
  const [cc, setCc] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [docResponse, historyResponse] = await Promise.all([
          authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/tour-documents`, { cache: 'no-store', headers: authHeaders() }),
          authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/emails`, { cache: 'no-store', headers: authHeaders() }),
        ]);
        if (!docResponse.ok) throw new Error(`Không tải được chứng từ: ${await apiError(docResponse)}`);
        const doc = (await docResponse.json()) as OrderTourDocumentsModel;
        // The template store is optional: the dialog still works when it cannot be read.
        const stored = await authFetch(`${apiBase}/api/settings/email-templates`, { cache: 'no-store', headers: authHeaders() }).then((response) => (response.ok ? (response.json() as Promise<EmailTemplate[]>) : [])).catch(() => [] as EmailTemplate[]);
        const sent = historyResponse.ok ? ((await historyResponse.json()) as { configured: boolean; rows: EmailHistoryRow[] }) : { configured: true, rows: [] };
        if (cancelled) return;
        const group = holdGroupId ? doc.holdGroups?.find((entry) => entry.id === holdGroupId) : undefined;
        setModel(doc);
        setTemplates(stored);
        setConfigured(sent.configured);
        setHistory(sent.rows);
        const supplier = supplierId ? orderSuppliers(doc).find((entry) => entry.id === supplierId) : undefined;
        setTo(suggestedRecipients(doc, kind, holdGroupId, supplierId).join(', '));
        if (kind === 'supplier-booking') {
          setSubject(`Đặt dịch vụ - ${doc.order.name} (${doc.order.systemCode})${supplier ? ` - ${supplier.name}` : ''}`);
          setMessage(`Kính gửi Quý đối tác${supplier ? ` ${supplier.name}` : ''},\n\nCông ty xin đặt các dịch vụ cho tour ${doc.order.name} theo file đính kèm. Nhờ Quý đối tác xác nhận và gửi lại mã booking.\n\nTrân trọng.`);
        } else {
          setSubject(`${label}${group ? ` nhóm ${group.code}` : ''} - ${doc.order.name} (${doc.order.systemCode})`);
          setMessage(`Kính gửi Quý khách,\n\nCông ty xin gửi ${label.toLowerCase()} cho tour ${doc.order.name}. Chi tiết trong file đính kèm.\n\nTrân trọng.`);
        }
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : 'Không tải được chứng từ.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiBase, typePath, orderId, kind, label, holdGroupId, supplierId]);

  async function send() {
    if (!model || busy) return;
    const recipients = splitEmails(to);
    if (!recipients.length) {
      setError('Nhập ít nhất một email người nhận.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const options = holdGroupId ? { holdGroupId } : supplierId ? { supplierId } : {};
      const response = await authFetch(`${apiBase}/api/orders/${typePath}/${orderId}/emails`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({
          documentKind: kind,
          to: recipients,
          cc: splitEmails(cc),
          subject: subject.trim(),
          message,
          fileName: orderTourDocumentFileName(model, kind, options),
          documentHtml: orderTourDocumentHtml(model, kind, options),
        }),
      });
      if (!response.ok) throw new Error(await apiError(response));
      onSent(`Đã gửi ${label} tới ${recipients.join(', ')}.`);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không gửi được email.');
    } finally {
      setBusy(false);
    }
  }

  const dialog = (
    <div className="modalOverlay orderFinanceDraftOverlay" role="dialog" aria-modal="true" aria-label="Gửi email chứng từ">
      <div className="modalPanel orderFinanceDraftModal orderEmailModal">
        <header><div><h2>Gửi email: {label}</h2><span>Chứng từ được đính kèm dạng Word, lấy theo dữ liệu đã lưu của đơn.</span></div><button type="button" className="secondaryButton" onClick={onClose}>Đóng</button></header>
        {loading ? <p className="orderHoldGroupTotal">Đang tải...</p> : (
          <>
            {!configured ? <p className="orderFinanceError" role="alert">Máy chủ chưa cấu hình gửi email (SMTP). Liên hệ quản trị hệ thống.</p> : null}
            <div className="orderEmailForm">
              <label>Đến<input type="text" value={to} placeholder="email1@..., email2@..." onChange={(event) => setTo(event.target.value)} /></label>
              <label>CC<input type="text" value={cc} onChange={(event) => setCc(event.target.value)} /></label>
              {templates.length ? (
                <label>Dùng email mẫu
                  <select value="" onChange={(event) => {
                    const picked = templates.find((row) => row.id === event.target.value);
                    if (!picked || !model) return;
                    setSubject(fillEmailTemplate(picked.subject, model.order).slice(0, 200));
                    setMessage(fillEmailTemplate(picked.body, model.order).slice(0, 5000));
                  }}>
                    <option value="">Chọn mẫu để điền tiêu đề và nội dung…</option>
                    {templates.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
                  </select>
                </label>
              ) : null}
              <label>Tiêu đề<input type="text" maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
              <label>Nội dung<textarea rows={6} maxLength={5000} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
            </div>
            {history.length ? (
              <div className="orderEmailHistory">
                <strong>Đã gửi gần đây</strong>
                <ul>
                  {history.slice(0, 5).map((row) => (
                    <li key={row.id}>
                      <span className={`statusPill ${row.status === 'SENT' ? 'status-confirmed' : 'status-cancelled'}`}>{row.status === 'SENT' ? 'Đã gửi' : 'Lỗi'}</span>
                      {' '}{dateTime(row.createdAt)} · {row.subject} · {row.toEmails.join(', ')}{row.sentByName ? ` · ${row.sentByName}` : ''}
                      {row.error ? <em> ({row.error})</em> : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </>
        )}
        {error ? <p className="orderFinanceError" role="alert">{error}</p> : null}
        <div className="modalActions"><button type="button" className="secondaryButton" onClick={onClose}>Bỏ qua</button><button type="button" disabled={busy || loading || !model || !configured} onClick={send}>{busy ? 'Đang gửi...' : 'Gửi email'}</button></div>
      </div>
    </div>
  );
  return typeof document === 'undefined' ? dialog : createPortal(dialog, document.body);
}
