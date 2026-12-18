'use client';

import type { CardRenderer } from '@hai2k2000/aiagent/react';
import { authFetch } from '../authFetch';
import { calculateDraftQuote, costItemAmount, draftPaxTierPrices, draftQuotePayload, formatVnd, type DraftItinerary, type DraftQuote } from '../../ai/tour-quote-math';

// Thẻ nháp tạo tour trong khung chat. Trợ lý chỉ soạn; người dùng sửa vài ô chính rồi tự bấm Lưu.
// Lưu gọi đúng API mà màn hình Báo giá tour / Tour mẫu đang dùng, nên quyền và kiểm tra dữ liệu giữ nguyên.

function browserApiBase() {
  const apiBase = process.env.NEXT_PUBLIC_API_URL || '';
  if (!apiBase || apiBase.includes('smarttour-api-1')) return '';
  return apiBase.replace(/\/$/, '');
}

async function postJson(path: string, body: unknown) {
  const response = await authFetch(`${browserApiBase()}/api${path}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!response) return { ok: false as const, error: 'Mất kết nối tới máy chủ, thử lại.' };
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const message = Array.isArray(data?.messages) ? (data.messages as string[]).join('; ') : typeof data?.message === 'string' ? data.message : `Lỗi ${response.status}`;
    return { ok: false as const, error: response.status === 403 ? 'Bạn chưa có quyền lưu mục này.' : message };
  }
  return { ok: true as const, data: data ?? {} };
}

const numberInput = (value: string) => {
  const parsed = Number(value.replace(/[^\d.-]/g, ''));
  return Number.isFinite(parsed) ? parsed : 0;
};

function ItineraryList({ days }: { days: DraftItinerary[] }) {
  return (
    <details className="aiTourDetails">
      <summary>Lịch trình {days.length} ngày</summary>
      <ol className="aiTourDays">
        {days.map((day) => (
          <li key={day.dayNo}>
            <strong>Ngày {day.dayNo}: {day.title}</strong>
            {day.content ? <p>{day.content}</p> : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

const COST_LABEL: Record<string, string> = { COMMON: 'Chung', HOTEL: 'Phòng/khách', PRIVATE: 'Riêng/khách' };

// Mở bằng tải lại trang: màn hình Báo giá tour chỉ đọc ?open= và danh sách mới khi vào trang.
export const TourQuoteDraftCard: CardRenderer = ({ card, update }) => {
  const quote = (card.data.quote ?? {}) as DraftQuote;
  if (!quote.costItems) return <div className="aia-muted">Phiếu báo giá không đọc được.</div>;
  const totals = calculateDraftQuote(quote);
  const tiers = draftPaxTierPrices(quote);
  const savedId = typeof card.result?.id === 'string' ? card.result.id : '';

  if (card.status === 'dismissed') return <div className="aia-muted">Đã bỏ phiếu báo giá nháp.</div>;
  if (card.status === 'sent') {
    return (
      <div className="aiTourCard">
        <div>✅ Đã lưu báo giá <strong>{String(card.result?.quoteCode ?? quote.quoteCode)}</strong> (trạng thái Nháp).</div>
        <div className="aia-muted">{quote.tourName} · giá bán {formatVnd(totals.sellingPrice)}/khách</div>
        {savedId ? <button type="button" className="aia-linkbtn" onClick={() => window.location.assign(`/quotes/tours?open=${encodeURIComponent(savedId)}`)}>Mở báo giá để chỉnh, chốt hoặc tạo đơn</button> : null}
      </div>
    );
  }

  const set = (patch: Partial<DraftQuote>) => update({ data: { ...card.data, quote: { ...quote, ...patch } } });
  const save = async () => {
    if (quote.quoteCode.trim().length < 2) return update({ error: 'Mã báo giá cần ít nhất 2 ký tự.' });
    update({ status: 'sending', error: undefined });
    const result = await postJson('/quotes/tours', draftQuotePayload(quote));
    if (result.ok) update({ status: 'sent', result: { id: result.data.id, quoteCode: result.data.quoteCode } });
    else update({ status: 'draft', error: result.error });
  };

  return (
    <div className="aia-form aiTourCard">
      <div className="aia-card-title">Báo giá tour nháp</div>
      <label>Tên tour<input value={quote.tourName ?? ''} onChange={(e) => set({ tourName: e.target.value })} /></label>
      <div className="aiTourGrid">
        <label>Mã báo giá<input value={quote.quoteCode} onChange={(e) => set({ quoteCode: e.target.value })} /></label>
        <label>Mã tour<input value={quote.tourCode} onChange={(e) => set({ tourCode: e.target.value.toUpperCase() })} /></label>
        <label>Khách/đoàn<input value={quote.customerName ?? ''} onChange={(e) => set({ customerName: e.target.value })} /></label>
        <label>Người lớn<input inputMode="numeric" value={quote.adultQty ?? 1} onChange={(e) => set({ adultQty: Math.max(1, numberInput(e.target.value)) })} /></label>
        <label>Trẻ em<input inputMode="numeric" value={quote.childQty ?? 0} onChange={(e) => set({ childQty: Math.max(0, numberInput(e.target.value)) })} /></label>
        <label>Lãi/khách<input inputMode="numeric" value={quote.profit ?? 0} onChange={(e) => set({ profit: Math.max(0, numberInput(e.target.value)) })} /></label>
      </div>
      {quote.route ? <div className="aia-muted">Tuyến: {quote.route}{quote.departureDate ? ` · đi ${quote.departureDate}` : ''}{quote.returnDate ? ` · về ${quote.returnDate}` : ''}</div> : null}
      <ItineraryList days={quote.itineraries} />
      <details className="aiTourDetails">
        <summary>Chiết tính {quote.costItems.length} khoản</summary>
        <table className="aiTourTable">
          <thead><tr><th>Khoản</th><th>Loại</th><th>SL×Lượt</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
          <tbody>
            {quote.costItems.map((item, index) => (
              <tr key={index} title={item.note || undefined}>
                <td>{item.description}{item.note ? <div className="aia-muted">{item.note}</div> : null}</td>
                <td>{COST_LABEL[item.costType] ?? item.costType}</td>
                <td>{item.quantity ?? 1}×{item.serviceCount ?? 1}</td>
                <td>{formatVnd(item.unitPrice ?? 0)}</td>
                <td>{formatVnd(costItemAmount(item))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <div className="aiTourTotals">
        <span>Chi phí chung đoàn <strong>{formatVnd(totals.commonCostTotal)}</strong></span>
        <span>Giá net/khách <strong>{formatVnd(totals.netPrice)}</strong></span>
        <span>Giá bán NL <strong>{formatVnd(totals.sellingPrice)}</strong></span>
        <span>Trẻ em <strong>{formatVnd(totals.childSellingPrice)}</strong></span>
        <span>Tỷ lệ lãi <strong>{totals.profitRate}%</strong></span>
      </div>
      {tiers.length ? (
        <div className="aia-muted">Theo số khách: {tiers.map((tier) => `${tier.pax} khách ${formatVnd(tier.sellingPrice)}`).join(' · ')}</div>
      ) : null}
      {card.error ? <div className="aia-error">{card.error}</div> : null}
      <div className="aia-row">
        <button type="button" className="aia-primary" disabled={card.status === 'sending'} onClick={() => void save()}>{card.status === 'sending' ? 'Đang lưu…' : 'Lưu báo giá'}</button>
        <button type="button" className="aia-secondary" onClick={() => update({ status: 'dismissed' })}>Bỏ</button>
      </div>
    </div>
  );
};

type ProgramDraft = { code: string; name: string; route?: string; durationDays: number; description?: string };

export const TourProgramDraftCard: CardRenderer = ({ card, update }) => {
  const program = (card.data.program ?? {}) as ProgramDraft;
  const days = (card.data.days ?? []) as DraftItinerary[];
  if (card.status === 'dismissed') return <div className="aia-muted">Đã bỏ phiếu tour mẫu nháp.</div>;
  if (card.status === 'sent') {
    const failedDays = Number(card.result?.failedDays ?? 0);
    return (
      <div className="aiTourCard">
        <div>✅ Đã lưu tour mẫu <strong>{program.code}</strong> với {Number(card.result?.savedDays ?? 0)} ngày lịch trình.</div>
        {failedDays ? <div className="aia-error">{failedDays} ngày chưa lưu được, thêm tay ở màn hình Tour mẫu.</div> : null}
        <button type="button" className="aia-linkbtn" onClick={() => window.location.assign('/tour-programs')}>Mở danh sách Tour mẫu</button>
      </div>
    );
  }
  const set = (patch: Partial<ProgramDraft>) => update({ data: { ...card.data, program: { ...program, ...patch } } });
  const save = async () => {
    update({ status: 'sending', error: undefined });
    const created = await postJson('/tour-programs', {
      code: program.code,
      name: program.name,
      route: program.route || undefined,
      durationDays: program.durationDays,
      description: program.description || undefined,
    });
    if (!created.ok) return update({ status: 'draft', error: created.error });
    const id = String(created.data.id ?? '');
    let savedDays = 0;
    let failedDays = 0;
    for (const day of days) {
      const result = await postJson(`/tour-programs/${encodeURIComponent(id)}/itinerary-days`, { dayNumber: day.dayNo, title: day.title, description: day.content || undefined });
      if (result.ok) savedDays += 1;
      else failedDays += 1;
    }
    update({ status: 'sent', result: { id, savedDays, failedDays } });
  };
  return (
    <div className="aia-form aiTourCard">
      <div className="aia-card-title">Tour mẫu nháp</div>
      <label>Tên tour<input value={program.name ?? ''} onChange={(e) => set({ name: e.target.value })} /></label>
      <div className="aiTourGrid">
        <label>Mã tour mẫu<input value={program.code ?? ''} onChange={(e) => set({ code: e.target.value.toUpperCase() })} /></label>
        <label>Số ngày<input inputMode="numeric" value={program.durationDays ?? 1} onChange={(e) => set({ durationDays: Math.max(1, numberInput(e.target.value)) })} /></label>
      </div>
      <label>Tuyến điểm<input value={program.route ?? ''} onChange={(e) => set({ route: e.target.value })} /></label>
      {program.description ? <details className="aiTourDetails"><summary>Mô tả</summary><p>{program.description}</p></details> : null}
      <ItineraryList days={days} />
      {card.error ? <div className="aia-error">{card.error}</div> : null}
      <div className="aia-row">
        <button type="button" className="aia-primary" disabled={card.status === 'sending'} onClick={() => void save()}>{card.status === 'sending' ? 'Đang lưu…' : 'Lưu tour mẫu'}</button>
        <button type="button" className="aia-secondary" onClick={() => update({ status: 'dismissed' })}>Bỏ</button>
      </div>
    </div>
  );
};
