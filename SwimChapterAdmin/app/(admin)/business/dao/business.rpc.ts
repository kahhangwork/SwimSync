import { supabase } from "@/lib/supabase";

export function regenerateJoinCode(tenantId: string) {
  return supabase.rpc("regenerate_join_code", { p_tenant_id: tenantId });
}
