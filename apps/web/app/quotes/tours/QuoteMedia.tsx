'use client';
import { BookOpen, ImagePlus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { authFetch, authHeaders } from '../../authFetch';

export type QuoteImage = { id: string; fileName: string; fileUrl: string; caption?: string | null };
export type LibraryProgram = { id: string; code: string; name: string; route?: string | null; durationDays: number; itineraryDays: Array<{ dayNumber: number; title: string; description?: string | null }> };

async function apiError(response: Response, fallback: string) {
  const data = await response.json().catch(() => null) as { message?: unknown } | null;
  const message = Array.isArray(data?.message) ? data?.message.join(', ') : data?.message;
  return typeof message === 'string' && message ? message : fallback;
}

/** "Lấy lịch trình từ thư viện": pick a tour program and copy its day-by-day itinerary into the quote. */
export function ProgramLibraryPicker({ apiBase, onPick }: { apiBase: string; onPick: (program: LibraryProgram) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<LibraryProgram[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function load(term = search) {
    setBusy(true);
    setError('');
    try {
      const response = await authFetch(`${apiBase}/api/quotes/tour-programs${term.trim() ? `?search=${encodeURIComponent(term.trim())}` : ''}`, { headers: authHeaders(), cache: 'no-store' });
      if (!response.ok) throw new Error(await apiError(response, 'Không tải được thư viện chương trình.'));
      const data = await response.json();
      setRows(Array.isArray(data) ? data : []);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tải được thư viện chương trình.');
    } finally {
      setBusy(false);
    }
  }
  if (!open) return <button type="button" className="secondaryButton" onClick={() => { setOpen(true); void load(''); }}><BookOpen size={16} /> Lấy lịch trình từ thư viện</button>;
  return <section className="memberScanPanel" aria-label="Thư viện chương trình tour">
    <header><strong>Thư viện chương trình tour</strong><button type="button" className="iconButton" aria-label="Đóng" onClick={() => setOpen(false)}><X size={16} /></button></header>
    <div className="formGrid"><label className="span2">Tìm chương trình<input value={search} placeholder="Tên, mã hoặc tuyến" onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void load(); } }} /></label></div>
    {error ? <p className="quoteFieldError" role="alert">{error}</p> : null}
    {busy ? <p className="mutedText">Đang tải...</p> : rows.length ? <table className="memberScanTable"><thead><tr><th>Mã</th><th>Chương trình</th><th>Số ngày</th><th /></tr></thead><tbody>{rows.map((row) => <tr key={row.id}><td>{row.code}</td><td>{row.name}{row.route ? <span> · {row.route}</span> : null}</td><td>{row.itineraryDays.length || row.durationDays}</td><td><button type="button" disabled={!row.itineraryDays.length} title={row.itineraryDays.length ? 'Thay lịch trình báo giá bằng lịch trình này' : 'Chương trình chưa có lịch trình theo ngày'} onClick={() => { if (window.confirm(`Thay lịch trình hiện tại bằng ${row.itineraryDays.length} ngày của "${row.name}"?`)) { onPick(row); setOpen(false); } }}>Dùng</button></td></tr>)}</tbody></table> : <p className="mutedText">Không có chương trình nào.</p>}
  </section>;
}

/** Photo gallery on a saved quote (TourKit: thư viện ảnh). */
export function QuoteGallery({ apiBase, quoteId, images, onChange }: { apiBase: string; quoteId: string; images: QuoteImage[]; onChange: (images: QuoteImage[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError('');
    const added: QuoteImage[] = [];
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.append('file', file);
        const response = await authFetch(`${apiBase}/api/quotes/tours/${quoteId}/images`, { method: 'POST', headers: authHeaders(), body: form });
        if (!response.ok) throw new Error(`${file.name}: ${await apiError(response, 'không tải lên được')}`);
        added.push(await response.json());
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Không tải ảnh lên được.');
    } finally {
      if (added.length) onChange([...images, ...added]);
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!window.confirm('Xóa ảnh này?')) return;
    const response = await authFetch(`${apiBase}/api/quotes/tours/${quoteId}/images/${id}`, { method: 'DELETE', headers: authHeaders() });
    if (response.ok) onChange(images.filter((image) => image.id !== id));
    else setError(await apiError(response, 'Không xóa được ảnh.'));
  }
  return <section className="panel">
    <div className="sectionHeader"><h2>Thư viện ảnh</h2><label className="secondaryButton"><ImagePlus size={16} /> {busy ? 'Đang tải...' : 'Thêm ảnh'}<input hidden type="file" accept="image/*" multiple disabled={busy} onChange={(event) => { void upload(event.currentTarget.files); event.currentTarget.value = ''; }} /></label></div>
    {error ? <p className="quoteFieldError" role="alert">{error}</p> : null}
    {images.length ? <div className="quoteGallery">{images.map((image) => <figure key={image.id}><a href={`${apiBase}${image.fileUrl}`} target="_blank" rel="noreferrer"><img src={`${apiBase}${image.fileUrl}`} alt={image.caption || image.fileName} loading="lazy" /></a><figcaption>{image.caption || image.fileName}<button type="button" className="iconButton dangerButton" aria-label={`Xóa ${image.fileName}`} onClick={() => void remove(image.id)}><Trash2 size={12} /></button></figcaption></figure>)}</div> : <p className="mutedText">Chưa có ảnh.</p>}
  </section>;
}
