import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";
import type { ReferralSettings } from "../types";

export function loadReferralSettings(tenantId: string) {
  return supabase.from("tenants")
    .select("referral_enabled, referral_discount_type, referral_discount_value, referral_reward_expiry_days")
    .eq("id", tenantId).single<ReferralSettings>();
}

export function saveReferralSettings(tenantId: string, patch: Partial<ReferralSettings>, seen: Partial<ReferralSettings>) {
  return saveTenantSettings<ReferralSettings>(tenantId, patch, seen,
    "referral_enabled, referral_discount_type, referral_discount_value, referral_reward_expiry_days");
}
