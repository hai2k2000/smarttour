export type CommissionRuleRange = { minRevenue?: number | null; maxRevenue?: number | null };

export function rangesOverlap(a: CommissionRuleRange, b: CommissionRuleRange): boolean {
  const aMin = a.minRevenue ?? 0;
  const aMax = a.maxRevenue ?? Infinity;
  const bMin = b.minRevenue ?? 0;
  const bMax = b.maxRevenue ?? Infinity;
  return aMin <= bMax && bMin <= aMax;
}
