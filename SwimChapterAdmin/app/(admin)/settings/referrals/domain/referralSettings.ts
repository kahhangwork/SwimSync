import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { computeReferralDiscount, type DiscountType } from "@/lib/referralDiscount";
import { loadReferralSettings, saveReferralSettings } from "../dao/referralSettings.repo";
import type { ReferralSettings } from "../types";

const MAX_DISCOUNT = 99_999_999.99;
const MAX_DAYS = 36_500;
const EXAMPLE_PRICE = 400;
const EXAMPLE_INVOICE = 160;

const money = (amount: number) => `S$${amount.toFixed(2)}`;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function checkInvoices(v: ReferralSettings): string | null {
  const { referral_invoice_enabled: on, referral_invoice_discount_type: type, referral_invoice_discount_value: value } = v;
  if (type === null) {
    if (value !== null) return "Choose percent off or dollars off for monthly invoices.";
    return on ? "Choose a discount for monthly invoices, or turn it off." : null;
  }
  if (type !== "percent" && type !== "amount") return "Choose percent off or dollars off for monthly invoices.";
  if (value === null || !(value > 0)) return "Enter a monthly invoice discount above 0, or choose no discount type.";
  if (type === "percent" && value > 100) return "A percent discount can't be more than 100.";
  if (Number(value.toFixed(2)) !== value) return "Enter a monthly invoice discount with no more than 2 decimals.";
  return value > MAX_DISCOUNT ? "That discount is too large." : null;
}

function check(v: ReferralSettings): string | null {
  const { referral_discount_type: type, referral_discount_value: value, referral_reward_expiry_days: expiry } = v;
  if (type !== null && type !== "percent" && type !== "amount") return "Choose percent off or dollars off.";
  if (type !== null && value === null) return "Enter a discount, or choose no discount type.";
  if (value !== null && !(value >= 0)) return "Enter a discount of 0 or more.";
  if (value !== null && type === "percent" && value > 100) return "A percent discount can't be more than 100.";
  if (value !== null && Number(value.toFixed(2)) !== value) return "Enter a discount with no more than 2 decimals.";
  if (value !== null && value > MAX_DISCOUNT) return "That discount is too large.";
  if (expiry !== null && !(Number.isInteger(expiry) && expiry > 0)) {
    return "Enter the time to use a reward as a whole number of days, or leave it blank for no limit.";
  }
  if (expiry !== null && expiry > MAX_DAYS) return "That time to use a reward is too long.";
  return checkInvoices(v);
}

const discountType = (type: DiscountType | null) => (type === null ? "None" : type === "percent" ? "Percent off" : "Dollars off");
const amount = (value: number | null) => (value === null ? "None" : String(value));

const describe: { [K in keyof ReferralSettings]: (value: ReferralSettings[K]) => string } = {
  referral_enabled: (on) => (on ? "On" : "Off"),
  referral_discount_type: discountType,
  referral_discount_value: amount,
  referral_reward_expiry_days: (n) => (n === null ? "No limit" : days(n)),
  referral_invoice_enabled: (on) => (on ? "On" : "Off"),
  referral_invoice_discount_type: discountType,
  referral_invoice_discount_value: amount,
};

export const referralSettings: SettingsSpec<ReferralSettings> = {
  id: "referrals",
  area: "packages",
  areaOf: (key) => (key.startsWith("referral_invoice_") ? ["packages", "billing"] : "packages"),
  labels: {
    referral_enabled: "Referrals",
    referral_discount_type: "Discount type",
    referral_discount_value: "Discount",
    referral_reward_expiry_days: "Time to use a reward",
    referral_invoice_enabled: "Discount monthly invoices",
    referral_invoice_discount_type: "Monthly invoice discount type",
    referral_invoice_discount_value: "Monthly invoice discount",
  },
  groups: [
    ["referral_enabled", "referral_discount_type", "referral_discount_value", "referral_reward_expiry_days"],
    ["referral_invoice_enabled", "referral_invoice_discount_type", "referral_invoice_discount_value"],
  ],
  check,
  describe: (key, value) => describe[key](value),
  load: loadReferralSettings,
  save: saveReferralSettings,
};

export function referralExample(values: ReferralSettings): string | null {
  if (check(values)) return null;
  if (!values.referral_enabled) return "Referrals are off, so nobody gets a referral discount. Families can still see their code.";
  const { referral_discount_type: type, referral_discount_value: value, referral_reward_expiry_days: expiry } = values;
  const { referral_invoice_enabled: onInvoices, referral_invoice_discount_type: invoiceType, referral_invoice_discount_value: invoiceValue } = values;
  const costs = [
    ...(type !== null && value !== null
      ? [`A friend's first ${money(EXAMPLE_PRICE)} package costs ${money(EXAMPLE_PRICE - computeReferralDiscount(type, value, EXAMPLE_PRICE))}.`] : []),
    ...(onInvoices && invoiceType !== null && invoiceValue !== null
      ? [`A friend's first ${money(EXAMPLE_INVOICE)} monthly invoice costs ${money(EXAMPLE_INVOICE - computeReferralDiscount(invoiceType, invoiceValue, EXAMPLE_INVOICE))}.`] : []),
  ];
  if (costs.length === 0) return null;
  const once = costs.length > 1 ? " Each friend gets one discount, on whichever comes first." : "";
  const limit = expiry === null
    ? "has no time limit on their reward"
    : `has ${days(expiry)} to use their reward`;
  return `${costs.join(" ")}${once} The family who referred them ${limit}.`;
}
