import { onSaleNow } from "./onSale";

type Discount = { referral_discount_type: string | null; referral_discount_value: number | null };
export type OnSale = Discount & { no_expiry: boolean; lesson_count: number; rate_per_lesson: number };
export type ReferralTerms = Discount & {
  referral_enabled: boolean;
  referral_invoice_enabled: boolean;
  referral_invoice_discount_type: string | null;
  referral_invoice_discount_value: number | null;
};
type Read<T> = PromiseLike<{ data: T | null; error: unknown }>;

const hundredths = (n: number | null) => Math.round(Number(n ?? 0) * 100);

function reallyCheaper(p: Omit<OnSale, "no_expiry">, terms: Discount): boolean {
  const total = p.lesson_count * hundredths(p.rate_per_lesson);
  const value = hundredths(terms.referral_discount_value);
  const centsOff = terms.referral_discount_type === "percent" ? Math.round((value * total) / 10000) : value;
  return terms.referral_discount_type !== null && Math.min(total, centsOff) > 0;
}

export function everyPackageDiscounted(school: ReferralTerms | null, onSale: readonly Omit<OnSale, "no_expiry">[]): boolean {
  if (!school?.referral_enabled) return false;
  return onSale.length > 0 && onSale.every((p) => reallyCheaper(p, p.referral_discount_type ? p : school));
}

export const invoicesDiscounted = (school: ReferralTerms | null): boolean =>
  !!school?.referral_enabled && school.referral_invoice_enabled && school.referral_invoice_discount_type !== null &&
  hundredths(school.referral_invoice_discount_value) > 0;

export async function discountedFirst(terms: Read<ReferralTerms>, products: Read<OnSale[]>, charging: Read<{ enabled: boolean }[]>): Promise<string | null> {
  try {
    const [school, packages, rule] = await Promise.all([terms, products, charging]);
    if (school.error || packages.error) return null;
    const onSale = onSaleNow(packages.data ?? [], rule.error || !rule.data ? null : rule.data[0]?.enabled === true);
    const bills = [
      onSale && everyPackageDiscounted(school.data, onSale) ? "package" : "",
      invoicesDiscounted(school.data) ? "monthly invoice" : "",
    ].filter(Boolean);
    return bills.length > 0 ? `first ${bills.join(" or ")}` : null;
  } catch {
    return null;
  }
}
