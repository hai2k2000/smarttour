'use client';

import { AtSign, MessageSquare, Send, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { authFetch, authHeaders, authJsonHeaders } from '../../authFetch';

type Staff = { id: string; name: string };
type QuoteComment = {
  id: string;
  content: string;
  createdBy: string | null;
  createdAt: string;
  mentions: Staff[];
  canDelete: boolean;
};

async function apiError(response: Response, fallback: string) {
  const data = await response.json().catch(() => null) as { message?: unknown } | null;
  const message = Array.isArray(data?.message) ? data?.message.join(', ') : data?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** Discussion on a tour quote with @mentions (TourKit: bình luận báo giá). Mentioned staff get an email when SMTP is set up. */
export default function QuoteComments({ quoteId, apiBase }: { quoteId: string; apiBase: string }) {
  const [comments, setComments] = useState<QuoteComment[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [content, setContent] = useState('');
  const [mentions, setMentions] = useState<Staff[]>([]);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let alive = true;
    setComments([]);
    setError('');
    authFetch(`${apiBase}/api/quotes/tours/${quoteId}/comments`, { cache: 'no-store', headers: authHeaders() })
      .then(async (response) => {
        if (!response.ok) throw new Error(await apiError(response, 'Không tải được bình luận.'));
        const data = await response.json();
        if (alive) setComments(Array.isArray(data) ? data : []);
      })
      .catch((caught: Error) => alive && setError(caught.message));
    authFetch(`${apiBase}/api/auth/staff`, { headers: authHeaders() })
      .then(async (response) => (response.ok ? response.json() : []))
      .then((data) => alive && setStaff(Array.isArray(data) ? data.filter((row) => row?.id && row?.name) : []))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [quoteId, apiBase]);

  function addMention(id: string) {
    const person = staff.find((row) => row.id === id);
    if (person && !mentions.some((row) => row.id === id)) setMentions((current) => [...current, person]);
    setPick('');
  }

  async function submit() {
    if (!content.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await authFetch(`${apiBase}/api/quotes/tours/${quoteId}/comments`, {
        method: 'POST',
        headers: authJsonHeaders(),
        body: JSON.stringify({ content: content.trim(), mentionUserIds: mentions.map((row) => row.id) }),
      });
      if (!response.ok) throw new Error(await apiError(response, 'Không gửi được bình luận.'));
      const created = await response.json() as QuoteComment & { emailed?: number };
      setComments((current) => [...current, created]);
      setContent('');
      setMentions([]);
      if (created.emailed) setNotice(`Đã gửi email báo cho ${created.emailed} người được nhắc.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không gửi được bình luận.');
    } finally {
      setBusy(false);
    }
  }

  async function remove(comment: QuoteComment) {
    if (!window.confirm('Xóa bình luận này?')) return;
    setError('');
    const response = await authFetch(`${apiBase}/api/quotes/tours/${quoteId}/comments/${comment.id}`, { method: 'DELETE', headers: authHeaders() });
    if (!response.ok) {
      setError(await apiError(response, 'Không xóa được bình luận.'));
      return;
    }
    setComments((current) => current.filter((row) => row.id !== comment.id));
  }

  const available = staff.filter((row) => !mentions.some((picked) => picked.id === row.id));

  return (
    <section className="panel quoteFormSection quoteComments">
      <h3><MessageSquare size={16} /> Trao đổi về báo giá ({comments.length})</h3>
      {comments.length ? (
        <ol className="quoteCommentList">
          {comments.map((comment) => (
            <li key={comment.id}>
              <div className="quoteCommentMeta">
                <strong>{comment.createdBy || 'Không rõ'}</strong>
                <span>{new Date(comment.createdAt).toLocaleString('vi-VN')}</span>
                {comment.canDelete ? <button type="button" className="iconButton quoteCommentDelete" aria-label="Xóa bình luận" onClick={() => remove(comment)}><Trash2 size={14} /></button> : null}
              </div>
              <p>{comment.content}</p>
              {comment.mentions.length ? <div className="quoteCommentMentions">{comment.mentions.map((person) => <span key={person.id}>@{person.name}</span>)}</div> : null}
            </li>
          ))}
        </ol>
      ) : <p className="muted">Chưa có trao đổi nào.</p>}
      <div className="quoteCommentForm">
        <textarea rows={3} maxLength={4000} placeholder="Viết trao đổi, ví dụ: anh kiểm tra giúp giá khách sạn đêm 2" value={content} onChange={(event) => setContent(event.target.value)} />
        <div className="quoteCommentActions">
          <label className="quoteMentionPick"><AtSign size={15} />
            <select aria-label="Nhắc đến nhân viên" value={pick} onChange={(event) => addMention(event.target.value)}>
              <option value="">Nhắc đến...</option>
              {available.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
            </select>
          </label>
          {mentions.map((person) => (
            <span key={person.id} className="quoteMentionChip">@{person.name}<button type="button" aria-label={`Bỏ nhắc ${person.name}`} onClick={() => setMentions((current) => current.filter((row) => row.id !== person.id))}><X size={12} /></button></span>
          ))}
          <button type="button" disabled={busy || !content.trim()} onClick={submit}><Send size={15} /> {busy ? 'Đang gửi' : 'Gửi'}</button>
        </div>
        {error ? <p className="quoteFieldError">{error}</p> : null}
        {notice ? <p className="muted">{notice}</p> : null}
      </div>
    </section>
  );
}
