import { BadRequestException } from '@nestjs/common';
import { OrderType, Prisma } from '@prisma/client';

/**
 * Order code patterns (TourKit: cấu trúc mã đơn theo từng loại đơn).
 * Tokens: {YYYY} {YY} {MM} {DD} from the departure date (or today, Vietnam time, when the order has none),
 * {SEQ} / {SEQ2}..{SEQ6} a running number padded to that width. Everything else is copied as is.
 */
export const DEFAULT_ORDER_CODE_PATTERNS: Record<OrderType, string> = {
  FIT_TOUR: 'FIT{YY}{MM}{DD}-{SEQ3}',
  GIT_COMBO: 'GIT{YY}{MM}{DD}-{SEQ3}',
  LANDTOUR: 'LT{YY}{MM}{DD}-{SEQ3}',
  HOTEL_BOOKING: 'HB{YY}{MM}{DD}-{SEQ3}',
  SINGLE_SERVICE: 'DV{YY}{MM}{DD}-{SEQ3}',
  FLIGHT_ORDER: 'VE{YY}{MM}{DD}-{SEQ3}',
  VISA_ORDER: 'VS{YY}{MM}{DD}-{SEQ3}',
  GROUP_FLIGHT: 'VD{YY}{MM}{DD}-{SEQ3}',
};

export const ORDER_CODE_PATTERN_MAX = 60;
const TOKEN = /\{(YYYY|YY|MM|DD|SEQ[2-6]?)\}/g;
const LITERAL = /^[A-Za-z0-9_\-./]*$/;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Returns an error message, or null when the pattern is usable. */
export function orderCodePatternError(pattern: string): string | null {
  const value = pattern.trim();
  if (!value) return 'Nhập cấu trúc mã đơn';
  if (value.length > ORDER_CODE_PATTERN_MAX) return `Cấu trúc mã đơn tối đa ${ORDER_CODE_PATTERN_MAX} ký tự`;
  const literal = value.replace(TOKEN, '');
  if (/[{}]/.test(literal)) return 'Cấu trúc mã đơn có mã thay thế không hợp lệ; chỉ dùng {YYYY} {YY} {MM} {DD} {SEQ} {SEQ2}..{SEQ6}';
  if (!LITERAL.test(literal)) return 'Phần chữ trong mã đơn chỉ được dùng chữ không dấu, số và các ký tự _ - . /';
  if ((value.match(/\{SEQ[2-6]?\}/g) ?? []).length > 1) return 'Cấu trúc mã đơn chỉ được có một {SEQ}';
  if (!literal && !/\{SEQ/.test(value)) return 'Cấu trúc mã đơn cần có tiền tố hoặc {SEQ}';
  return null;
}

function dateParts(date: Date) {
  const vn = new Date(date.getTime() + VN_OFFSET_MS).toISOString();
  return { YYYY: vn.slice(0, 4), YY: vn.slice(2, 4), MM: vn.slice(5, 7), DD: vn.slice(8, 10) };
}

/** Splits the rendered pattern around {SEQ}: codes are prefix + number + suffix. */
export function renderOrderCodeParts(pattern: string, date: Date) {
  const parts = dateParts(date);
  const seq = pattern.match(/\{SEQ([2-6]?)\}/);
  const fill = (text: string) => text.replace(/\{(YYYY|YY|MM|DD)\}/g, (_, key: keyof typeof parts) => parts[key]);
  if (!seq || seq.index === undefined) return { prefix: fill(pattern), suffix: '', width: 0, hasSeq: false };
  return { prefix: fill(pattern.slice(0, seq.index)), suffix: fill(pattern.slice(seq.index + seq[0].length)), width: Number(seq[1] || 1), hasSeq: true };
}

export function renderOrderCode(pattern: string, date: Date, sequence: number) {
  const parts = renderOrderCodeParts(pattern, date);
  return parts.hasSeq ? `${parts.prefix}${String(sequence).padStart(parts.width, '0')}${parts.suffix}` : parts.prefix;
}

/** Highest running number already used for this prefix/suffix, so numbering continues after deletes and imports. */
export function maxSequence(codes: string[], prefix: string, suffix: string) {
  let max = 0;
  for (const code of codes) {
    if (!code.startsWith(prefix) || !code.endsWith(suffix)) continue;
    const middle = code.slice(prefix.length, code.length - suffix.length);
    if (/^\d{1,9}$/.test(middle)) max = Math.max(max, Number(middle));
  }
  return max;
}

export async function orderCodePattern(tx: Prisma.TransactionClient, type: OrderType) {
  const row = await tx.orderCodeConfig.findUnique({ where: { type }, select: { pattern: true } });
  return row?.pattern || DEFAULT_ORDER_CODE_PATTERNS[type];
}

/**
 * Next free code for a new order. A transaction-scoped advisory lock per type keeps two saves
 * from taking the same number; a pattern without {SEQ} gets -2, -3... when the code is taken.
 */
export async function nextOrderCode(tx: Prisma.TransactionClient, type: OrderType, departure?: string | Date | null) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'order-code:' + type}))`;
  const pattern = await orderCodePattern(tx, type);
  const parsed = departure ? new Date(departure) : null;
  const date = parsed && !Number.isNaN(parsed.getTime()) ? parsed : new Date();
  const parts = renderOrderCodeParts(pattern, date);
  const taken = await tx.order.findMany({ where: { systemCode: { startsWith: parts.prefix } }, select: { systemCode: true } });
  const codes = taken.map((row) => row.systemCode);
  if (parts.hasSeq) return renderOrderCode(pattern, date, maxSequence(codes, parts.prefix, parts.suffix) + 1);
  const used = new Set(codes);
  if (!used.has(parts.prefix)) return parts.prefix;
  for (let n = 2; n < 10000; n += 1) if (!used.has(`${parts.prefix}-${n}`)) return `${parts.prefix}-${n}`;
  throw new BadRequestException('Không sinh được mã đơn mới, hãy nhập mã thủ công');
}
