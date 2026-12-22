import { supabase } from "@/lib/supabase";

export function saveTenantSettings<V extends object>(
  tenantId: string,
  patch: Record<string, unknown>,
  seen: Partial<V>,
  columns: string
) {
  let query = supabase.from("tenants").update(patch).eq("id", tenantId);
  for (const [column, value] of Object.entries(seen)) {
    query = value === null ? query.is(column, null) : query.eq(column, value as string);
  }
  return query.select(columns).single<V>();
}
