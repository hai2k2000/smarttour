export function sameFeedbackPerson(a: { phone?: string | null; memberName?: string | null }, b: { phone?: string | null; memberName?: string | null }) {
  const phoneA = a.phone?.replace(/\D/g, '');
  const phoneB = b.phone?.replace(/\D/g, '');
  if (phoneA && phoneB) return phoneA === phoneB;
  return a.memberName?.trim().toLowerCase() === b.memberName?.trim().toLowerCase();
}
