import { supabase } from "@/lib/supabase";

export const fetchReferralTerms = (tenantId: string) =>
  supabase
    .from("tenants")
    .select("referral_enabled, referral_discount_type, referral_discount_value, referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value")
    .eq("id", tenantId)
    .single();

export const fetchDiscountsOnSale = (tenantId: string) =>
  supabase
    .from("package_products")
    .select("lesson_count, rate_per_lesson, no_expiry, referral_discount_type, referral_discount_value")
    .eq("tenant_id", tenantId)
    .eq("is_active", true);

export const fetchChargeTerms = (tenantId: string) =>
  supabase
    .from("absence_charge_terms")
    .select("enabled")
    .eq("tenant_id", tenantId)
    .order("id", { ascending: false })
    .limit(1);
