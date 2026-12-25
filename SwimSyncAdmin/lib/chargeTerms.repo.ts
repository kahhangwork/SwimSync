import { supabase } from "@/lib/supabase";

export function readChargeTerms(tenantId: string) {
  return supabase
    .from("absence_charge_terms")
    .select("id, enabled, notice_hours")
    .eq("tenant_id", tenantId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
}

export function readEverCharged(tenantId: string) {
  return supabase
    .from("absence_charge_terms")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("enabled", true)
    .limit(1)
    .maybeSingle();
}
