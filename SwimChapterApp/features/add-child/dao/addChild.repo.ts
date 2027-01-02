import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable } from "@/lib/database.overrides";

export const fetchActiveJoinedTenants = () =>
  supabase
    .from("parent_tenants")
    .select("tenant_id, is_active, tenants(id, display_name)")
    .eq("is_active", true)
    .order("joined_at");

export type JoinedTenantRow = RlsNullable<DataOf<typeof fetchActiveJoinedTenants>[number], "tenants">;
