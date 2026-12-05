type Amount = number | { toString(): string } | null | undefined;
export type CommissionRuleRange = { minRevenue?: Amount; maxRevenue?: Amount };

const num = (value: Amount) => (value == null ? null : Number(value));

export function rangesOverlap(a: CommissionRuleRange, b: CommissionRuleRange): boolean {
  const aMin = num(a.minRevenue) ?? 0;
  const aMax = num(a.maxRevenue) ?? Infinity;
  const bMin = num(b.minRevenue) ?? 0;
  const bMax = num(b.maxRevenue) ?? Infinity;
  return aMin <= bMax && bMin <= aMax;
}

// A rule with no revenue range is the fallback (default) for its order type.
export function isFallbackRule(rule: CommissionRuleRange): boolean {
  return rule.minRevenue == null && rule.maxRevenue == null;
}

// Two fallbacks of one type conflict; a fallback never conflicts with ranged rules.
export function rulesConflict(a: CommissionRuleRange, b: CommissionRuleRange): boolean {
  const aFallback = isFallbackRule(a);
  const bFallback = isFallbackRule(b);
  if (aFallback || bFallback) return aFallback && bFallback;
  return rangesOverlap(a, b);
}

// Order: ranged rule of the type, fallback of the type, ranged rule for all types, fallback for all types.
export function pickCommissionRule<T extends CommissionRuleRange & { productType?: unknown }>(rules: T[], type: unknown, revenue: number): T | undefined {
  const inRange = (rule: T) => !isFallbackRule(rule) && (num(rule.minRevenue) ?? 0) <= revenue && revenue <= (num(rule.maxRevenue) ?? Infinity);
  const ofType = rules.filter((rule) => rule.productType === type);
  const general = rules.filter((rule) => rule.productType == null);
  return ofType.find(inRange) || ofType.find(isFallbackRule) || general.find(inRange) || general.find(isFallbackRule);
}
