import { supabase } from "@/lib/supabase";
import { saveTenantSettings } from "@/lib/tenantSettings.repo";
import type { ReferralSettings } from "../types";

const COLUMNS =
  "referral_enabled, referral_discount_type, referral_discount_value, referral_reward_expiry_days, referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value";

export function loadReferralSettings(tenantId: string) {
  return supabase.from("tenants")
    .select(COLUMNS)
    .eq("id", tenantId).single<ReferralSettings>();
}

export function saveReferralSettings(tenantId: string, patch: Partial<ReferralSettings>, seen: Partial<ReferralSettings>) {
  return saveTenantSettings<ReferralSettings>(tenantId, patch, seen, COLUMNS);
}
