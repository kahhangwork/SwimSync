type Discount = { referral_discount_type: string | null; referral_discount_value: number | null };
export type ReferralTerms = Discount & { referral_enabled: boolean };
type Read<T> = PromiseLike<{ data: T | null; error: unknown }>;

export function everyPackageDiscounted(school: ReferralTerms | null, onSale: readonly Discount[]): boolean {
  if (!school?.referral_enabled) return false;
  const usual = school.referral_discount_type ? Number(school.referral_discount_value) : 0;
  return onSale.length > 0 && onSale.every((p) => (p.referral_discount_type ? Number(p.referral_discount_value) : usual) > 0);
}

export async function canPromiseDiscount(terms: Read<ReferralTerms>, onSale: Read<Discount[]>): Promise<boolean> {
  try {
    const [school, packages] = await Promise.all([terms, onSale]);
    return !school.error && !packages.error && everyPackageDiscounted(school.data, packages.data ?? []);
  } catch {
    return false;
  }
}
