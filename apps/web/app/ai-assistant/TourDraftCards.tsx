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

async function sendJson(method: 'POST' | 'PUT', path: string, body: unknown) {
  const response = await authFetch(`${browserApiBase()}/api${path}`, {
    method,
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

const postJson = (path: string, body: unknown) => sendJson('POST', path, body);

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

const STATUS_LABEL: Record<string, string> = { DRAFT: 'Nháp', PENDING: 'Chờ duyệt', APPROVED: 'Đã chốt', REJECTED: 'Từ chối' };

/** Sửa báo giá đã lưu: so giá cũ/mới, người dùng bấm "Cập nhật báo giá" thì gửi PUT như màn hình Báo giá tour. */
export const TourQuoteUpdateCard: CardRenderer = ({ card, update }) => {
  const quote = (card.data.quote ?? {}) as DraftQuote;
  const id = String(card.data.id ?? '');
  const before = (card.data.before ?? {}) as { netPrice?: number; sellingPrice?: number; totalPax?: number; profit?: number };
  if (!quote.costItems || !id) return <div className="aia-muted">Phiếu sửa báo giá không đọc được.</div>;
  const totals = calculateDraftQuote(quote);
  const tiers = draftPaxTierPrices(quote);
  const openQuote = () => window.location.assign(`/quotes/tours?open=${encodeURIComponent(id)}`);

  if (card.status === 'dismissed') return <div className="aia-muted">Đã bỏ phiếu sửa báo giá {quote.quoteCode}.</div>;
  if (card.status === 'sent') {
    return (
      <div className="aiTourCard">
        <div>✅ Đã cập nhật báo giá <strong>{quote.quoteCode}</strong>.</div>
        <div className="aia-muted">Giá bán {formatVnd(Number(card.result?.sellingPrice ?? totals.sellingPrice))}/khách</div>
        <button type="button" className="aia-linkbtn" onClick={openQuote}>Mở báo giá</button>
      </div>
    );
  }

  const set = (patch: Partial<DraftQuote>) => update({ data: { ...card.data, quote: { ...quote, ...patch } } });
  const save = async () => {
    update({ status: 'sending', error: undefined });
    const { quoteCode: _code, ...payload } = draftQuotePayload(quote);
    const result = await sendJson('PUT', `/quotes/tours/${encodeURIComponent(id)}`, payload);
    if (result.ok) update({ status: 'sent', result: { id, sellingPrice: Number(result.data.sellingPrice ?? totals.sellingPrice) } });
    else update({ status: 'draft', error: result.error });
  };
  const diff = totals.sellingPrice - (before.sellingPrice ?? 0);

  return (
    <div className="aia-form aiTourCard">
      <div className="aia-card-title">Sửa báo giá {quote.quoteCode} <span className="aia-muted">({STATUS_LABEL[String(card.data.status)] ?? String(card.data.status ?? '')})</span></div>
      {card.data.summary ? <div className="aia-muted">{String(card.data.summary)}</div> : null}
      <label>Tên tour<input value={quote.tourName ?? ''} onChange={(e) => set({ tourName: e.target.value })} /></label>
      <div className="aiTourGrid">
        <label>Người lớn<input inputMode="numeric" value={quote.adultQty ?? 1} onChange={(e) => set({ adultQty: Math.max(1, numberInput(e.target.value)) })} /></label>
        <label>Trẻ em<input inputMode="numeric" value={quote.childQty ?? 0} onChange={(e) => set({ childQty: Math.max(0, numberInput(e.target.value)) })} /></label>
        <label>Lãi/khách<input inputMode="numeric" value={quote.profit ?? 0} onChange={(e) => set({ profit: Math.max(0, numberInput(e.target.value)) })} /></label>
      </div>
      <ItineraryList days={quote.itineraries} />
      <details className="aiTourDetails">
        <summary>Chiết tính {quote.costItems.length} khoản</summary>
        <table className="aiTourTable">
          <thead><tr><th>Khoản</th><th>Loại</th><th>SL×Lượt</th><th>Đơn giá</th><th>Thành tiền</th></tr></thead>
          <tbody>
            {quote.costItems.map((item, index) => (
              <tr key={index}>
                <td>{item.description}{item.note ? <div className="aia-muted">{item.note}</div> : null}</td>
                <td>{COST_LABEL[item.costType] ?? item.costType}</td>
                <td>{item.quantity ?? 1}×{item.serviceCount ?? 1}</td>
                <td>{formatVnd(item.unitPrice ?? 0)}{item.currency && item.currency !== 'VND' ? ` ${item.currency}` : ''}</td>
                <td>{formatVnd(costItemAmount(item))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <div className="aiTourTotals">
        <span>Giá net/khách <strong>{formatVnd(before.netPrice ?? 0)} → {formatVnd(totals.netPrice)}</strong></span>
        <span>Giá bán NL <strong>{formatVnd(before.sellingPrice ?? 0)} → {formatVnd(totals.sellingPrice)}</strong></span>
        <span>Chênh <strong>{diff >= 0 ? '+' : ''}{formatVnd(diff)}</strong></span>
        <span>Tỷ lệ lãi <strong>{totals.profitRate}%</strong></span>
      </div>
      {tiers.length ? <div className="aia-muted">Theo số khách: {tiers.map((tier) => `${tier.pax} khách ${formatVnd(tier.sellingPrice)}`).join(' · ')}</div> : null}
      {card.data.status === 'APPROVED' ? <div className="aia-muted">Báo giá đã chốt với khách; sửa xong nhớ gửi lại khách.</div> : null}
      {card.error ? <div className="aia-error">{card.error}</div> : null}
      <div className="aia-row">
        <button type="button" className="aia-primary" disabled={card.status === 'sending'} onClick={() => void save()}>{card.status === 'sending' ? 'Đang lưu…' : 'Cập nhật báo giá'}</button>
        <button type="button" className="aia-secondary" onClick={() => update({ status: 'dismissed' })}>Bỏ</button>
      </div>
    </div>
  );
};

const ORDER_TYPE_OPTIONS = [
  { value: 'landtours', label: 'Đơn LandTour' },
  { value: 'git-combos', label: 'Đơn GIT / Combo' },
  { value: 'fit-tours', label: 'Đơn tour FIT' },
];

/** Tạo đơn từ báo giá đã chốt: cùng API với nút "Tạo đơn hàng" của màn hình Báo giá tour. */
export const QuoteConvertCard: CardRenderer = ({ card, update }) => {
  const data = card.data as { id?: string; quoteCode?: string; tourName?: string; departureDate?: string; sellingPrice?: number; orderType?: string; adultQty?: number; childQty?: number; infantQty?: number };
  const id = String(data.id ?? '');
  if (!id) return <div className="aia-muted">Phiếu tạo đơn không đọc được.</div>;
  if (card.status === 'dismissed') return <div className="aia-muted">Đã bỏ phiếu tạo đơn từ báo giá {data.quoteCode}.</div>;
  if (card.status === 'sent') {
    const orderId = String(card.result?.orderId ?? '');
    const route = String(card.result?.route ?? data.orderType ?? 'landtours');
    return (
      <div className="aiTourCard">
        <div>✅ Đã tạo đơn <strong>{String(card.result?.systemCode ?? '')}</strong> từ báo giá {data.quoteCode}.</div>
        {orderId ? <button type="button" className="aia-linkbtn" onClick={() => window.location.assign(`/orders/${route}?open=${encodeURIComponent(orderId)}`)}>Mở đơn để điều hành dịch vụ</button> : null}
      </div>
    );
  }
  const set = (patch: Partial<typeof data>) => update({ data: { ...card.data, ...patch } });
  const save = async () => {
    update({ status: 'sending', error: undefined });
    const result = await postJson(`/quotes/tours/${encodeURIComponent(id)}/convert`, {
      orderType: data.orderType ?? 'landtours',
      adultQty: data.adultQty ?? 1,
      childQty: data.childQty ?? 0,
      infantQty: data.infantQty ?? 0,
    });
    if (!result.ok) return update({ status: 'draft', error: result.error });
    const order = (result.data.convertedOrder ?? {}) as { id?: string; systemCode?: string };
    update({ status: 'sent', result: { orderId: order.id ?? '', systemCode: order.systemCode ?? '', route: data.orderType ?? 'landtours' } });
  };
  return (
    <div className="aia-form aiTourCard">
      <div className="aia-card-title">Tạo đơn hàng từ báo giá {data.quoteCode}</div>
      <div className="aia-muted">{data.tourName}{data.departureDate ? ` · đi ${data.departureDate}` : ''}{data.sellingPrice ? ` · giá bán ${formatVnd(data.sellingPrice)}/khách` : ''}</div>
      <label>Loại đơn
        <select value={data.orderType ?? 'landtours'} onChange={(e) => set({ orderType: e.target.value })}>
          {ORDER_TYPE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <div className="aiTourGrid">
        <label>Người lớn chốt<input inputMode="numeric" value={data.adultQty ?? 1} onChange={(e) => set({ adultQty: Math.max(0, numberInput(e.target.value)) })} /></label>
        <label>Trẻ em<input inputMode="numeric" value={data.childQty ?? 0} onChange={(e) => set({ childQty: Math.max(0, numberInput(e.target.value)) })} /></label>
        <label>Em bé<input inputMode="numeric" value={data.infantQty ?? 0} onChange={(e) => set({ infantQty: Math.max(0, numberInput(e.target.value)) })} /></label>
      </div>
      <div className="aia-muted">Số khách khác báo giá thì giá bán được tính lại theo đúng công thức báo giá; báo giá gốc giữ nguyên.</div>
      {card.error ? <div className="aia-error">{card.error}</div> : null}
      <div className="aia-row">
        <button type="button" className="aia-primary" disabled={card.status === 'sending'} onClick={() => void save()}>{card.status === 'sending' ? 'Đang tạo…' : 'Tạo đơn'}</button>
        <button type="button" className="aia-secondary" onClick={() => update({ status: 'dismissed' })}>Bỏ</button>
      </div>
    </div>
  );
};

type CompareOption = {
  name: string;
  difference?: string;
  netPrice: number;
  sellingPrice: number;
  childSellingPrice: number;
  profit: number;
  profitRate: number;
  groups: { group: string; perPax: number }[];
  tierPrices: { pax: number; sellingPrice: number }[];
  estimatedLines?: number;
};

/** Bảng so sánh phương án: chỉ để xem, chọn xong trợ lý mới lập phiếu báo giá. */
export const TourOptionsCompareCard: CardRenderer = ({ card }) => {
  const options = (card.data.options ?? []) as CompareOption[];
  const pax = (card.data.pax ?? {}) as { adultQty?: number; childQty?: number };
  if (!options.length) return <div className="aia-muted">Bảng so sánh không đọc được.</div>;
  const cheapest = Math.min(...options.map((option) => option.sellingPrice));
  const groups = [...new Set(options.flatMap((option) => option.groups.map((group) => group.group)))];
  const tiers = [...new Set(options.flatMap((option) => option.tierPrices.map((tier) => tier.pax)))].sort((a, b) => a - b);
  return (
    <div className="aiTourCard">
      <div className="aia-card-title">So sánh phương án: {String(card.data.tourName ?? '')}</div>
      <div className="aia-muted">Tính cho {pax.adultQty ?? 1} người lớn{pax.childQty ? `, ${pax.childQty} trẻ em` : ''}; giá mỗi khách.</div>
      <div className="aiTourScroll">
        <table className="aiTourTable aiTourCompare">
          <thead>
            <tr><th></th>{options.map((option) => <th key={option.name}>{option.name}</th>)}</tr>
          </thead>
          <tbody>
            {options.some((option) => option.difference) ? (
              <tr><td>Khác biệt</td>{options.map((option) => <td key={option.name} className="aia-muted">{option.difference}</td>)}</tr>
            ) : null}
            {groups.map((group) => (
              <tr key={group}>
                <td>{group}</td>
                {options.map((option) => <td key={option.name}>{formatVnd(option.groups.find((entry) => entry.group === group)?.perPax ?? 0)}</td>)}
              </tr>
            ))}
            <tr><td><strong>Giá net</strong></td>{options.map((option) => <td key={option.name}><strong>{formatVnd(option.netPrice)}</strong></td>)}</tr>
            <tr><td>Lãi/khách</td>{options.map((option) => <td key={option.name}>{formatVnd(option.profit)} ({option.profitRate}%)</td>)}</tr>
            <tr>
              <td><strong>Giá bán NL</strong></td>
              {options.map((option) => (
                <td key={option.name}>
                  <strong>{formatVnd(option.sellingPrice)}</strong>
                  {option.sellingPrice > cheapest ? <div className="aia-muted">+{formatVnd(option.sellingPrice - cheapest)}</div> : <div className="aia-muted">rẻ nhất</div>}
                </td>
              ))}
            </tr>
            <tr><td>Trẻ em</td>{options.map((option) => <td key={option.name}>{formatVnd(option.childSellingPrice)}</td>)}</tr>
            {tiers.map((tierPax) => (
              <tr key={tierPax}>
                <td>{tierPax} khách</td>
                {options.map((option) => <td key={option.name}>{formatVnd(option.tierPrices.find((tier) => tier.pax === tierPax)?.sellingPrice ?? 0)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {options.some((option) => option.estimatedLines) ? <div className="aia-muted">Có dòng giá ước tính, cần kiểm tra lại trước khi gửi khách.</div> : null}
      <div className="aia-muted">Chọn phương án nào thì nhắn trợ lý để lập phiếu báo giá.</div>
    </div>
  );
};

const EMAIL_KIND: Record<string, string> = { khach_hang: 'gửi khách hàng', nha_cung_cap: 'gửi nhà cung cấp', noi_bo: 'nội bộ' };
const MAILTO_MAX = 1800;
const splitEmails = (value: string) => value.split(/[,;\s]+/).map((item) => item.trim()).filter(Boolean);

/** Email nháp: người dùng sửa, sao chép hoặc mở bằng ứng dụng email của mình. Phần mềm không tự gửi. */
export const EmailDraftCard: CardRenderer = ({ card, update }) => {
  const data = card.data as { kind?: string; to?: string[]; cc?: string[]; subject?: string; body?: string; related?: string };
  if (card.status === 'dismissed') return <div className="aia-muted">Đã bỏ email nháp.</div>;
  const set = (patch: Partial<typeof data>) => update({ data: { ...card.data, ...patch }, error: undefined });
  const fullText = `${data.subject ?? ''}\n\n${data.body ?? ''}`;
  const mailto = `mailto:${(data.to ?? []).map(encodeURIComponent).join(',')}?${[
    data.cc?.length ? `cc=${data.cc.map(encodeURIComponent).join(',')}` : '',
    `subject=${encodeURIComponent(data.subject ?? '')}`,
    `body=${encodeURIComponent(data.body ?? '')}`,
  ].filter(Boolean).join('&')}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(fullText);
      update({ result: { ...(card.result ?? {}), copied: true }, error: undefined });
    } catch {
      update({ error: 'Trình duyệt không cho sao chép, hãy bôi đen nội dung để chép.' });
    }
  };
  const open = () => {
    if (mailto.length > MAILTO_MAX) return update({ error: 'Thư dài quá để mở thẳng, bấm "Sao chép" rồi dán vào email.' });
    window.location.href = mailto;
    update({ result: { ...(card.result ?? {}), opened: true } });
  };
  return (
    <div className="aia-form aiTourCard">
      <div className="aia-card-title">Email nháp {EMAIL_KIND[data.kind ?? ''] ?? ''}{data.related ? <span className="aia-muted"> · {data.related}</span> : null}</div>
      <label>Gửi đến<input value={(data.to ?? []).join(', ')} placeholder="email người nhận" onChange={(e) => set({ to: splitEmails(e.target.value) })} /></label>
      <label>CC<input value={(data.cc ?? []).join(', ')} onChange={(e) => set({ cc: splitEmails(e.target.value) })} /></label>
      <label>Tiêu đề<input value={data.subject ?? ''} onChange={(e) => set({ subject: e.target.value })} /></label>
      <label>Nội dung<textarea rows={10} value={data.body ?? ''} onChange={(e) => set({ body: e.target.value })} /></label>
      {card.result?.copied ? <div className="aia-muted">Đã sao chép tiêu đề và nội dung.</div> : null}
      {card.result?.opened ? <div className="aia-muted">Đã mở ứng dụng email; thư chỉ đi khi anh/chị bấm Gửi ở đó.</div> : null}
      {card.error ? <div className="aia-error">{card.error}</div> : null}
      <div className="aia-row">
        <button type="button" className="aia-primary" onClick={open} disabled={!(data.to ?? []).length}>Mở ứng dụng email</button>
        <button type="button" className="aia-secondary" onClick={() => void copy()}>Sao chép</button>
        <button type="button" className="aia-secondary" onClick={() => update({ status: 'dismissed' })}>Bỏ</button>
      </div>
    </div>
  );
};
