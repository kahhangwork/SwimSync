import { supabase } from "@/lib/supabase";

export const joinTenantByCode = (code: string) =>
  supabase.rpc("join_tenant_by_code", {
    p_code: code,
  });
