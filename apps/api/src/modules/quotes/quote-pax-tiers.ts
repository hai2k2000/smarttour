import { BadRequestException } from '@nestjs/common';

/** At most this many group sizes per quote ("báo giá theo khoảng khách"). */
export const MAX_PAX_TIERS = 12;

/**
 * Clean the pax tiers a user typed: whole numbers from 1 to 999, no duplicates, ascending.
 * TourKit lets one quote cover a range (for example 20 to 30 guests) so sales doesn't redo it when the group size moves.
 */
export function normalizePaxTiers(input: unknown): number[] {
  if (input === undefined || input === null) return [];
  if (!Array.isArray(input)) throw new BadRequestException('Bảng giá theo số khách phải là danh sách số khách.');
  const tiers = new Set<number>();
  for (const value of input) {
    const pax = Number(value);
    if (!Number.isInteger(pax) || pax < 1 || pax > 999) {
      throw new BadRequestException('Mỗi mốc số khách phải là số nguyên từ 1 đến 999.');
    }
    tiers.add(pax);
  }
  if (tiers.size > MAX_PAX_TIERS) throw new BadRequestException(`Tối đa ${MAX_PAX_TIERS} mốc số khách cho một báo giá.`);
  return [...tiers].sort((a, b) => a - b);
}

export type PaxTierPricingInput = {
  commonCostTotal: number;
  privateCostTotal: number;
  profit: number;
  commission: number;
  discount: number;
  childPricePercent: number;
  infantPricePercent: number;
};

/**
 * Price per guest at a given group size, with the same formula as the quote itself:
 * common costs are shared by the group, hotel and private costs are per guest, and profit, commission and discount are per guest.
 */
export function priceAtPax(input: PaxTierPricingInput, pax: number) {
  const totalPax = Math.max(1, Math.floor(pax));
  const netPrice = input.commonCostTotal / totalPax + input.privateCostTotal;
  const sellingPrice = Math.max(0, netPrice + input.profit + input.commission - input.discount);
  return {
    pax: totalPax,
    netPrice,
    sellingPrice,
    childSellingPrice: sellingPrice * input.childPricePercent / 100,
    infantSellingPrice: sellingPrice * input.infantPricePercent / 100,
    profitRate: sellingPrice > 0 ? input.profit / sellingPrice * 100 : 0,
    groupProfit: input.profit * totalPax,
  };
}

export function paxTierPrices(input: PaxTierPricingInput, tiers: number[]) {
  return tiers.map((pax) => priceAtPax(input, pax));
}
