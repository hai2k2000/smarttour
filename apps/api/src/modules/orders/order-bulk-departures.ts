import { BadRequestException } from '@nestjs/common';

export const BULK_DEPARTURE_MAX = 60;
export const BULK_DEPARTURE_MAX_RANGE_DAYS = 366;
const DAY = 24 * 3600 * 1000;

function dayStart(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) throw new BadRequestException('Ngày không hợp lệ');
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Departure days (UTC midnight) between two dates, inclusive, on the chosen weekdays (0 = Sunday). */
export function bulkDepartureDates(fromDate: string, toDate: string, weekdays: number[]) {
  const from = dayStart(fromDate);
  const to = dayStart(toDate);
  if (to < from) throw new BadRequestException('Ngày kết thúc phải sau ngày bắt đầu');
  if ((to - from) / DAY > BULK_DEPARTURE_MAX_RANGE_DAYS) throw new BadRequestException(`Khoảng ngày tối đa ${BULK_DEPARTURE_MAX_RANGE_DAYS} ngày`);
  const days = new Set(weekdays.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6));
  if (!days.size) throw new BadRequestException('Chọn ít nhất một thứ trong tuần');
  const dates: Date[] = [];
  for (let time = from; time <= to; time += DAY) {
    const date = new Date(time);
    if (days.has(date.getUTCDay())) dates.push(date);
  }
  if (!dates.length) throw new BadRequestException('Không có ngày khởi hành nào khớp các thứ đã chọn');
  if (dates.length > BULK_DEPARTURE_MAX) throw new BadRequestException(`Tối đa ${BULK_DEPARTURE_MAX} tour mỗi lần (đang chọn ${dates.length})`);
  return dates;
}

type Template = { startDate: Date | null; endDate: Date | null; receiveDeadline: Date | null; closeDeadline: Date | null };

/** Dates of one new departure: end date and deadlines keep the template's distance from its start date. */
export function shiftedDepartureDates(template: Template, start: Date) {
  if (!template.startDate) throw new BadRequestException('Tour mẫu cần có ngày khởi hành để tính ngày về và hạn chốt');
  const base = template.startDate.getTime();
  const shift = (value: Date | null) => (value ? new Date(start.getTime() + (value.getTime() - base)).toISOString() : undefined);
  return {
    startDate: start.toISOString(),
    endDate: shift(template.endDate),
    receiveDeadline: shift(template.receiveDeadline),
    closeDeadline: shift(template.closeDeadline),
  };
}

export function departureCode(baseCode: string, start: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  const stamp = `${pad(start.getUTCDate())}${pad(start.getUTCMonth() + 1)}${String(start.getUTCFullYear()).slice(-2)}`;
  return `${baseCode.replace(/-\d{6}$/, '')}-${stamp}`;
}

export const BULK_PRICE_MODES = ['SET', 'PERCENT', 'AMOUNT'] as const;
export type BulkPriceMode = (typeof BULK_PRICE_MODES)[number];

/**
 * New public price for one departure (TourKit: chỉnh giá hàng loạt). SET replaces the price, PERCENT and AMOUNT
 * move the current one up or down. A departure without a price can only be SET. Prices are rounded to 1.000 đ.
 */
export function bulkPublicPrice(current: number | null, mode: BulkPriceMode, value: number) {
  if (mode === 'SET') {
    if (value < 0) throw new BadRequestException('Giá mới không được âm');
    return Math.round(value);
  }
  if (current === null) return null;
  const next = mode === 'PERCENT' ? current * (1 + value / 100) : current + value;
  if (next < 0) throw new BadRequestException('Mức giảm làm giá âm, kiểm tra lại số nhập');
  return Math.round(next / 1000) * 1000;
}
