
export type DiscountType = "percent" | "amount";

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
