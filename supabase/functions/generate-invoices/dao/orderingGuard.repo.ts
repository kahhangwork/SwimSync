
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import { readPaged } from "./paging.ts";

type Db = SupabaseClient<Database>;

export function readSealedMonths(supabase: Db, tenantId: string) {
  return readPaged(
    () => supabase
      .from("billing_periods")
      .select("billing_month", { count: "exact" })
      .eq("tenant_id", tenantId),
    "billing_month",
    "billing_periods"
  );
}

export function readTenantCreatedAt(supabase: Db, tenantId: string) {
  return supabase
      .from("tenants")
      .select("created_at")
      .eq("id", tenantId)
      .maybeSingle();
}

export function readGuardClasses(supabase: Db, tenantId: string) {
  return readPaged(
    () => supabase
      .from("classes")
      .select("id, day_of_week, is_active, deactivated_at", { count: "exact" })
      .eq("tenant_id", tenantId),
    "id",
    "classes"
  );
}

export async function readFirstSessionDate(supabase: Db, tenantId: string) {
  const { data, error, count } = await supabase
    .from("lesson_sessions")
    .select("session_date, classes!inner(tenant_id)", { count: "exact" })
    .eq("classes.tenant_id", tenantId)
    .order("session_date")
    .limit(1);
  if (error) throw new Error(error.message);
  if (!data || count == null || data.length !== Math.min(count, 1)) {
    throw new Error("Could not determine the first lesson date");
  }
  return data[0]?.session_date ?? null;
}
