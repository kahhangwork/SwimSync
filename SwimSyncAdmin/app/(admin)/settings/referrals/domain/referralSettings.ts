import type { SettingsSpec } from "@/components/settings/useSettingsForm";
import { computeReferralDiscount } from "@/lib/referralDiscount";
import { loadReferralSettings, saveReferralSettings } from "../dao/referralSettings.repo";
import type { ReferralSettings } from "../types";

const MAX_DISCOUNT = 99_999_999.99;
const MAX_DAYS = 36_500;
const EXAMPLE_PRICE = 400;

const money = (amount: number) => `S$${amount.toFixed(2)}`;
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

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
  return null;
}

const describe: { [K in keyof ReferralSettings]: (value: ReferralSettings[K]) => string } = {
  referral_enabled: (on) => (on ? "On" : "Off"),
  referral_discount_type: (type) => (type === null ? "None" : type === "percent" ? "Percent off" : "Dollars off"),
  referral_discount_value: (value) => (value === null ? "None" : String(value)),
  referral_reward_expiry_days: (n) => (n === null ? "No limit" : days(n)),
};

export const referralSettings: SettingsSpec<ReferralSettings> = {
  id: "referrals",
  area: "packages",
  labels: {
    referral_enabled: "Referrals",
    referral_discount_type: "Discount type",
    referral_discount_value: "Discount",
    referral_reward_expiry_days: "Time to use a reward",
  },
  groups: [["referral_enabled", "referral_discount_type", "referral_discount_value", "referral_reward_expiry_days"]],
  check,
  describe: (key, value) => describe[key](value),
  load: loadReferralSettings,
  save: saveReferralSettings,
};

export function referralExample(values: ReferralSettings): string | null {
  if (check(values)) return null;
  if (!values.referral_enabled) return "Referrals are off, so no package gets a referral discount. Families can still see their code.";
  const { referral_discount_type: type, referral_discount_value: value, referral_reward_expiry_days: expiry } = values;
  if (type === null || value === null) return null;
  const price = EXAMPLE_PRICE - computeReferralDiscount(type, value, EXAMPLE_PRICE);
  const limit = expiry === null
    ? "has no time limit on their reward"
    : `has ${days(expiry)} to use their reward`;
  return `A friend's first ${money(EXAMPLE_PRICE)} package costs ${money(price)}. The family who referred them ${limit}.`;
}
