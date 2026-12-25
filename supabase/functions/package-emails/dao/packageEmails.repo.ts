
import type { ServiceDb } from "../../_shared/clientBrands.ts";

const REWARD =
  "id, tenant_id, parent_id, expires_at, parents(profiles(full_name, email)), tenants(display_name, logo_url, referral_discount_type, referral_discount_value, referral_enabled, referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value)";

export function readReferralReward(svc: ServiceDb, reward_id: string) {
  return svc.from("referral_rewards").select(REWARD).eq("id", reward_id).maybeSingle();
}

export function readRewardEarnedBy(svc: ServiceDb, invoice_id: string) {
  return svc
    .from("referral_rewards")
    .select(`${REWARD}, referrals!inner(converted_invoice_id)` as const)
    .eq("kind", "referrer")
    .eq("referrals.converted_invoice_id", invoice_id)
    .maybeSingle();
}

export function readPackage(svc: ServiceDb, package_id: string) {
  return svc
      .from("parent_packages")
      .select(
        "id, status, name, lesson_count, rate_per_lesson, total_value, amount_payable, discount_amount, expires_on, no_expiry, start_date, public_token, offered_by, tenant_id, parents(profile_id, profiles(full_name, email)), tenants(display_name, logo_url), students!student_id(full_name)"
      )
      .eq("id", package_id)
      .maybeSingle();
}

export function readCallerTenant(svc: ServiceDb, caller: { id: string }) {
  return svc
        .from("profiles")
        .select("tenant_id")
        .eq("id", caller.id)
        .maybeSingle();
}
