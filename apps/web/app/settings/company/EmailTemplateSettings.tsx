'use client';

import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';

export type EmailTemplate = { id: string; name: string; subject: string; body: string };

export const EMAIL_TEMPLATE_FIELDS: Array<[string, string]> = [['{{ma_don}}', 'mã đơn'], ['{{ten_tour}}', 'tên tour / đơn']];

/** Fill the placeholders of a template with the order it is being sent for. */
export function fillEmailTemplate(text: string, order: { systemCode: string; name: string }) {
  return text.replaceAll('{{ma_don}}', order.systemCode).replaceAll('{{ten_tour}}', order.name);
}

const empty = { id: '', name: '', subject: '', body: '' };

async function apiMessage(response: Response) {
  const data = (await response.json().catch(() => null)) as { message?: string | string[] } | null;
  return Array.isArray(data?.message) ? data.message.join('; ') : data?.message || `HTTP ${response.status}`;
}

/** TourKit "Kho Email mẫu": wording staff reuse when emailing order documents. */
export default function EmailTemplateSettings() {
  const [rows, setRows] = useState<EmailTemplate[]>([]);
  const [form, setForm] = useState<EmailTemplate | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function load() {
    const response = await authFetch('/api/settings/email-templates', { cache: 'no-store', headers: authHeaders() });
    if (!response.ok) throw new Error(await apiMessage(response));
    setRows((await response.json()) as EmailTemplate[]);
  }

  useEffect(() => {
    load().catch((error: Error) => setMessage(`Không tải được email mẫu: ${error.message}`));
  }, []);

  async function save() {
    if (!form || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await authFetch(form.id ? `/api/settings/email-templates/${form.id}` : '/api/settings/email-templates', {
        method: form.id ? 'PUT' : 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ name: form.name.trim(), subject: form.subject.trim(), body: form.body.trim() }),
      });
      if (!response.ok) throw new Error(await apiMessage(response));
      setForm(null);
      await load();
      setMessage('Đã lưu email mẫu.');
    } catch (error) {
      setMessage(`Không lưu được: ${error instanceof Error ? error.message : 'lỗi không rõ'}`);
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: EmailTemplate) {
    if (!window.confirm(`Xóa email mẫu "${row.name}"?`)) return;
    setMessage('');
    const response = await authFetch(`/api/settings/email-templates/${row.id}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) { setMessage(`Không xóa được: ${await apiMessage(response)}`); return; }
    await load();
    setMessage('Đã xóa email mẫu.');
  }

  const ready = Boolean(form?.name.trim() && form.subject.trim() && form.body.trim());

  return (
    <section className="panel">
      <div className="sectionHeader">
        <div><h2>Kho email mẫu</h2><p>Mẫu tiêu đề và nội dung dùng lại khi gửi email chứng từ trong đơn hàng. Có thể chèn {EMAIL_TEMPLATE_FIELDS.map(([code, label]) => `${code} (${label})`).join(', ')}.</p></div>
        <div className="sectionActions"><button type="button" onClick={() => setForm({ ...empty })}>Thêm mẫu</button></div>
      </div>
      {message ? <p role="status">{message}</p> : null}
      {form ? (
        <div className="formGrid modalFormGrid">
          <label>Tên mẫu<input maxLength={120} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label>Tiêu đề email<input maxLength={200} value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })} /></label>
          <label className="span2">Nội dung<textarea rows={7} maxLength={5000} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} /></label>
          <div className="modalActions span2">
            <button type="button" className="secondaryButton" onClick={() => setForm(null)}>Bỏ qua</button>
            <button type="button" disabled={busy || !ready} onClick={() => void save()}>{busy ? 'Đang lưu…' : 'Lưu mẫu'}</button>
          </div>
        </div>
      ) : null}
      <div className="fitTableWrap">
        <table className="fitTable compactListTable">
          <thead><tr><th>Tên mẫu</th><th>Tiêu đề</th><th /></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td><strong>{row.name}</strong></td>
                <td title={row.body}>{row.subject}</td>
                <td style={{ whiteSpace: 'nowrap', width: 'auto' }}>
                  <button type="button" className="secondaryButton" onClick={() => setForm({ ...row })}>Sửa</button>{' '}
                  <button type="button" className="secondaryButton" onClick={() => void remove(row)}>Xóa</button>
                </td>
              </tr>
            ))}
            {rows.length === 0 ? <tr><td colSpan={3} className="tableEmptyState">Chưa có email mẫu nào.</td></tr> : null}
          </tbody>
        </table>
      </div>
    </section>
  );
}
