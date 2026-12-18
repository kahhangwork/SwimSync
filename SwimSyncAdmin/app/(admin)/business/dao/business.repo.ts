import { supabase } from "@/lib/supabase";

export function loadTenant(tenantId: string) {
  return supabase
    .from("tenants")
    .select("id, display_name, join_code")
    .eq("id", tenantId)
    .maybeSingle();
}

export function renameTenant(tenantId: string, displayName: string) {
  return supabase
    .from("tenants")
    .update({ display_name: displayName, updated_at: new Date().toISOString() })
    .eq("id", tenantId);
}
