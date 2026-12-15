
export type DiscountType = "percent" | "amount";

export type ResolvedDiscount = {
  type: DiscountType | null;
  value: number;
  source: "product" | "tenant" | "none";
};

export function resolveReferralDiscount(
  product: {
    referral_discount_type: DiscountType | null;
    referral_discount_value: number | null;
  },
  tenant: {
    referral_enabled: boolean;
    referral_discount_type: DiscountType | null;
    referral_discount_value: number | null;
  },
): ResolvedDiscount {
  if (!tenant.referral_enabled) return { type: null, value: 0, source: "none" };
  if (product.referral_discount_type != null) {
    return {
      type: product.referral_discount_type,
      value: product.referral_discount_value ?? 0,
      source: "product",
    };
  }
  if (tenant.referral_discount_type != null) {
    return {
      type: tenant.referral_discount_type,
      value: tenant.referral_discount_value ?? 0,
      source: "tenant",
    };
  }
  return { type: null, value: 0, source: "none" };
}

export function computeReferralDiscount(
  type: DiscountType | null,
  value: number,
  total: number,
): number {
  const raw =
    type === "percent"
      ? Math.round((value * total) / 100 * 100) / 100
      : type === "amount"
        ? value
        : 0;
  return Math.min(total, Math.max(0, raw));
}

export function discountLabel(type: DiscountType | null, value: number): string {
  if (type === "percent") return `${value}% off`;
  if (type === "amount") return `S$${value.toFixed(2)} off`;
  return "no discount";
}
