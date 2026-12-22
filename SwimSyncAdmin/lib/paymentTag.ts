export const PAYMENT_TAGS = ["monthly", "package"] as const;
export type PaymentTag = (typeof PAYMENT_TAGS)[number];

export const PAYMENT_TAG_LABEL: Record<PaymentTag, string> = { monthly: "Monthly", package: "Package" };

export const isPaymentTag = (value: unknown): value is PaymentTag =>
  (PAYMENT_TAGS as readonly unknown[]).includes(value);
