import type { DiscountType } from "@/lib/referralDiscount";

export type ReferralSettings = {
  referral_enabled: boolean;
  referral_discount_type: DiscountType | null;
  referral_discount_value: number | null;
  referral_reward_expiry_days: number | null;
  referral_invoice_enabled: boolean;
  referral_invoice_discount_type: DiscountType | null;
  referral_invoice_discount_value: number | null;
};
