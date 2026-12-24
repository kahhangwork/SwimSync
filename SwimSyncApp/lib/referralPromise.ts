type Discount = { referral_discount_type: string | null; referral_discount_value: number | null };
export type OnSale = Discount & { lesson_count: number; rate_per_lesson: number };
export type ReferralTerms = Discount & { referral_enabled: boolean };
type Read<T> = PromiseLike<{ data: T | null; error: unknown }>;

const hundredths = (n: number | null) => Math.round(Number(n ?? 0) * 100);

function reallyCheaper(p: OnSale, terms: Discount): boolean {
  const total = p.lesson_count * hundredths(p.rate_per_lesson);
  const value = hundredths(terms.referral_discount_value);
  const centsOff = terms.referral_discount_type === "percent" ? Math.round((value * total) / 10000) : value;
  return terms.referral_discount_type !== null && Math.min(total, centsOff) > 0;
}

export function everyPackageDiscounted(school: ReferralTerms | null, onSale: readonly OnSale[]): boolean {
  if (!school?.referral_enabled) return false;
  return onSale.length > 0 && onSale.every((p) => reallyCheaper(p, p.referral_discount_type ? p : school));
}

export async function canPromiseDiscount(terms: Read<ReferralTerms>, onSale: Read<OnSale[]>): Promise<boolean> {
  try {
    const [school, packages] = await Promise.all([terms, onSale]);
    return !school.error && !packages.error && everyPackageDiscounted(school.data, packages.data ?? []);
  } catch {
    return false;
  }
}
