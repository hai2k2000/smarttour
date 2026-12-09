import { Prisma } from '@prisma/client';
import { CreateOrderDto } from '../orders/dto/order.dto';

/** Order types a tour quote can become ("Tạo đơn hàng" on /quotes/tours). */
export const TOUR_QUOTE_ORDER_TYPES = ['landtours', 'git-combos', 'fit-tours'] as const;
export type TourQuoteOrderType = (typeof TOUR_QUOTE_ORDER_TYPES)[number];

type QuoteForOrder = Prisma.TourQuoteGetPayload<{ include: { costItems: true; itineraries: true } }>;

const COST_TYPE_LABEL: Record<string, string> = { COMMON: 'Chi phí chung', HOTEL: 'Khách sạn', PRIVATE: 'Chi phí riêng' };

const num = (value: Prisma.Decimal | number | null | undefined) => Number(value ?? 0);
const text = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
};
const round = (value: number, digits = 4) => Math.round(value * 10 ** digits) / 10 ** digits;
const isoDate = (value?: Date | null) => (value ? value.toISOString() : undefined);

/**
 * Map an approved tour quote to a new order, the way TourKit turns a quote into a tour order:
 * - selling prices per adult / child / infant become the order's sales lines (revenue);
 * - quote cost lines become the order's estimate (dự trù), which is reference only and not counted
 *   in cost, so the operator still books real services in the operation step;
 * - itinerary days and customer details are copied.
 * Quote amounts are already in VND (unit price x exchange rate), so the order is created in VND.
 */
export function tourQuoteToOrderDto(quote: QuoteForOrder): CreateOrderDto {
  const totalPax = Math.max(1, quote.totalPax || quote.adultQty + quote.childQty + quote.infantQty);
  const salesItems = [
    { label: 'Người lớn', qty: quote.adultQty, price: num(quote.sellingPrice) },
    { label: 'Trẻ em', qty: quote.childQty, price: num(quote.childSellingPrice) },
    { label: 'Em bé', qty: quote.infantQty, price: num(quote.infantSellingPrice) },
  ]
    .filter((row) => row.qty > 0)
    .map((row) => ({
      serviceType: 'Tour',
      description: `${quote.tourName || quote.tourCode} - ${row.label}`,
      quantity: row.qty,
      serviceCount: 1,
      unitPrice: round(row.price, 2),
      vat: 0,
    }));

  const budgetItems = quote.costItems.map((item) => {
    // The quote counts COMMON lines once per group and HOTEL/PRIVATE lines once per guest.
    const perGuest = item.costType !== 'COMMON';
    const quantity = num(item.quantity) * (perGuest ? totalPax : 1);
    const serviceCount = num(item.serviceCount);
    // Quote VAT/surcharge is an amount per line (per group or per guest); spread it into the unit price
    // so the estimate total matches the quote exactly.
    const units = num(item.quantity) * serviceCount;
    const surcharge = num(item.vat);
    const netPrice = num(item.unitPrice) * num(item.exchangeRate || 1) + (units > 0 ? surcharge / units : 0);
    const note = [
      text(item.note),
      perGuest ? `Báo giá tính theo khách x ${totalPax}` : undefined,
      surcharge > 0 ? 'Giá đã gồm VAT/phụ thu của báo giá' : undefined,
    ].filter(Boolean).join('. ');
    return {
      serviceType: text(item.serviceType) ?? COST_TYPE_LABEL[item.costType],
      description: text(item.description) ?? text(item.unit),
      quantity,
      serviceCount,
      netPrice: round(netPrice, 2),
      vat: 0,
      note: note || undefined,
    };
  });

  return {
    systemCode: `ORD-${quote.quoteCode}`,
    tourCode: quote.tourCode,
    name: quote.tourName || quote.route || quote.tourCode,
    route: text(quote.route),
    marketGroup: text(quote.marketGroup),
    bookingDate: new Date().toISOString(),
    paymentDate: isoDate(quote.paymentDate),
    startDate: isoDate(quote.departureDate),
    endDate: isoDate(quote.returnDate),
    currency: 'VND',
    exchangeRate: 1,
    customerId: quote.customerId ?? undefined,
    customerName: text(quote.customerName),
    customerPhone: text(quote.customerPhone),
    customerEmail: text(quote.customerEmail),
    customerAddress: text(quote.customerAddress),
    collaborator: text(quote.collaborator),
    operatorOwner: text(quote.operatorOwner),
    adultQty: quote.adultQty,
    childQty: quote.childQty,
    infantQty: quote.infantQty,
    quantity: totalPax,
    note: [`Tạo từ báo giá ${quote.quoteCode}`, text(quote.customerNote)].filter(Boolean).join('\n'),
    salesItems,
    budgetItems,
    itineraries: quote.itineraries.map((day) => ({ dayNo: day.dayNo, title: text(day.title), content: text(day.content) })),
    ...operationBrief(quote),
  };
}

const lines = (value?: string | null) => (value ?? '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean).slice(0, 100);

/** Quote operation brief -> order handover request, handover documents and survey questions (only when the quote has them). */
export function operationBrief(quote: { guideRequirement?: string | null; giftNote?: string | null; handoverDocs?: string | null; surveyQuestions?: string | null }) {
  const request = [text(quote.guideRequirement) ? `Yêu cầu HDV:\n${text(quote.guideRequirement)}` : '', text(quote.giftNote) ? `Quà tặng:\n${text(quote.giftNote)}` : ''].filter(Boolean).join('\n\n');
  const docs = lines(quote.handoverDocs);
  const questions = lines(quote.surveyQuestions);
  return {
    ...(request ? { handoverRequest: request } : {}),
    ...(docs.length ? { handoverItems: docs.map((itemName) => ({ itemName, quantity: 1 })) } : {}),
    ...(questions.length ? { surveyQuestions: questions.map((question) => ({ question })) } : {}),
  };
}
