// Cách tính giá báo giá tour, giữ y hệt QuotesService.calculateTourQuote (apps/api/src/modules/quotes/quotes.service.ts)
// để trợ lý và thẻ nháp báo đúng con số mà API sẽ lưu. Đổi công thức ở API thì đổi cả ở đây.

export type QuoteCostType = 'COMMON' | 'HOTEL' | 'PRIVATE';

export type DraftCostItem = {
  costType: QuoteCostType;
  serviceType?: string;
  description?: string;
  unit?: string;
  quantity?: number;
  serviceCount?: number;
  paxPerRoom?: number;
  currency?: string;
  exchangeRate?: number;
  unitPrice?: number;
  vat?: number;
  note?: string;
};

export type DraftItinerary = { dayNo: number; title?: string; content?: string };

export type DraftQuote = {
  quoteCode: string;
  tourCode: string;
  tourName?: string;
  route?: string;
  marketGroup?: string;
  currency?: string;
  exchangeRate?: number;
  departureDate?: string;
  returnDate?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerNote?: string;
  guideRequirement?: string;
  adultQty?: number;
  childQty?: number;
  infantQty?: number;
  paxTiers?: number[];
  profit?: number;
  commission?: number;
  discount?: number;
  childPricePercent?: number;
  infantPricePercent?: number;
  costItems: DraftCostItem[];
  itineraries: DraftItinerary[];
};

export function costItemAmount(item: DraftCostItem) {
  return (item.quantity ?? 1) * (item.serviceCount ?? 1) * (item.unitPrice ?? 0) * (item.exchangeRate ?? 1) + (item.vat ?? 0);
}

export function calculateDraftQuote(quote: Pick<DraftQuote, 'costItems' | 'adultQty' | 'childQty' | 'infantQty' | 'profit' | 'commission' | 'discount' | 'childPricePercent' | 'infantPricePercent'>, paxOverride?: number) {
  const items = quote.costItems ?? [];
  const commonCostTotal = items.filter((item) => item.costType === 'COMMON').reduce((sum, item) => sum + costItemAmount(item), 0);
  const privateCostTotal = items.filter((item) => item.costType !== 'COMMON').reduce((sum, item) => sum + costItemAmount(item), 0);
  const totalPax = paxOverride ?? Math.max(1, (quote.adultQty ?? 0) + (quote.childQty ?? 0) + (quote.infantQty ?? 0));
  const netPrice = commonCostTotal / Math.max(1, totalPax) + privateCostTotal;
  const profit = quote.profit ?? 0;
  const commission = quote.commission ?? 0;
  const discount = quote.discount ?? 0;
  const sellingPrice = Math.max(0, netPrice + profit + commission - discount);
  const childPricePercent = quote.childPricePercent ?? 75;
  const infantPricePercent = quote.infantPricePercent ?? 20;
  return {
    totalPax,
    commonCostTotal: Math.round(commonCostTotal),
    privateCostTotal: Math.round(privateCostTotal),
    netPrice: Math.round(netPrice),
    sellingPrice: Math.round(sellingPrice),
    childSellingPrice: Math.round(sellingPrice * childPricePercent / 100),
    infantSellingPrice: Math.round(sellingPrice * infantPricePercent / 100),
    profitRate: sellingPrice > 0 ? Math.round(profit / sellingPrice * 1000) / 10 : 0,
  };
}

/** Giá mỗi khách theo từng mốc số khách (chi phí chung chia đều cho số khách của mốc). */
export function draftPaxTierPrices(quote: DraftQuote) {
  return (quote.paxTiers ?? []).map((pax) => {
    const totals = calculateDraftQuote(quote, pax);
    return { pax, netPrice: totals.netPrice, sellingPrice: totals.sellingPrice };
  });
}

/** Dữ liệu gửi POST /api/quotes/tours (cùng dạng form Báo giá tour gửi). */
export function draftQuotePayload(quote: DraftQuote) {
  return {
    quoteCode: quote.quoteCode.trim(),
    tourCode: quote.tourCode.trim(),
    tourName: quote.tourName?.trim() || undefined,
    route: quote.route?.trim() || undefined,
    marketGroup: quote.marketGroup?.trim() || undefined,
    currency: quote.currency || 'VND',
    exchangeRate: quote.exchangeRate ?? 1,
    departureDate: quote.departureDate || undefined,
    returnDate: quote.returnDate || undefined,
    customerName: quote.customerName?.trim() || undefined,
    customerPhone: quote.customerPhone?.trim() || undefined,
    customerEmail: quote.customerEmail?.trim() || undefined,
    customerNote: quote.customerNote?.trim() || undefined,
    guideRequirement: quote.guideRequirement?.trim() || undefined,
    adultQty: quote.adultQty ?? 1,
    childQty: quote.childQty ?? 0,
    infantQty: quote.infantQty ?? 0,
    paxTiers: quote.paxTiers ?? [],
    profit: quote.profit ?? 0,
    commission: quote.commission ?? 0,
    discount: quote.discount ?? 0,
    childPricePercent: quote.childPricePercent ?? 75,
    infantPricePercent: quote.infantPricePercent ?? 20,
    costItems: quote.costItems.map((item) => ({
      costType: item.costType,
      serviceType: item.serviceType || undefined,
      description: item.description || undefined,
      unit: item.unit || undefined,
      quantity: item.quantity ?? 1,
      serviceCount: item.serviceCount ?? 1,
      paxPerRoom: item.paxPerRoom ?? 1,
      currency: item.currency || 'VND',
      exchangeRate: item.exchangeRate ?? 1,
      unitPrice: item.unitPrice ?? 0,
      vat: item.vat ?? 0,
      note: item.note || undefined,
    })),
    itineraries: quote.itineraries.map((day, index) => ({ dayNo: day.dayNo || index + 1, title: day.title || undefined, content: day.content || undefined })),
  };
}

export function formatVnd(value: number) {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}
