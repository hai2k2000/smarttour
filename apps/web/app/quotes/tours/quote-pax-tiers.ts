/** "Báo giá theo khoảng khách": one tour quote priced at several group sizes (same rules as the API's quote-pax-tiers.ts). */
export const MAX_PAX_TIERS = 12;

/** Read "20, 25, 30" (commas, semicolons or spaces) into sorted unique group sizes; returns an error for anything else. */
export function parsePaxTiers(value: string): { tiers: number[]; error?: string } {
  const parts = value.split(/[\s,;]+/).map((part) => part.trim()).filter(Boolean);
  const tiers = new Set<number>();
  for (const part of parts) {
    const pax = Number(part);
    if (!Number.isInteger(pax) || pax < 1 || pax > 999) return { tiers: [], error: `Mốc "${part}" không hợp lệ: nhập số khách nguyên từ 1 đến 999.` };
    tiers.add(pax);
  }
  if (tiers.size > MAX_PAX_TIERS) return { tiers: [], error: `Tối đa ${MAX_PAX_TIERS} mốc số khách.` };
  return { tiers: [...tiers].sort((a, b) => a - b) };
}

export type PaxPricingInput = {
  common: number;
  privateTotal: number;
  profit: number;
  commission: number;
  discount: number;
  childPercent: number;
  infantPercent: number;
};

/** Common costs are shared by the group; hotel/private costs, profit, commission and discount are per guest. */
export function priceAtPax(input: PaxPricingInput, pax: number) {
  const totalPax = Math.max(1, Math.floor(pax));
  const net = input.common / totalPax + input.privateTotal;
  const selling = Math.max(0, net + input.profit + input.commission - input.discount);
  return {
    pax: totalPax,
    net,
    selling,
    child: selling * input.childPercent / 100,
    infant: selling * input.infantPercent / 100,
    groupProfit: input.profit * totalPax,
  };
}
