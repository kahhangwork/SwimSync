import { supabase } from "@/lib/supabase";


export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadProfileTenantId(userId: string) {
  return supabase.from("profiles").select("tenant_id").eq("id", userId).single();
}

export function loadLocations() {
  return supabase
    .from("locations")
    .select("id, name, address, notes, sort_order, classes(id, is_active)")
    .is("archived_at", null)
    .order("sort_order")
    .order("name");
}

type LocationPayload = {
  name: string;
  address: string | null;
  notes: string | null;
  sort_order: number;
  updated_at: string;
};

export function updateLocation(id: string, payload: LocationPayload) {
  return supabase.from("locations").update(payload).eq("id", id);
}

export function insertLocation(
  payload: LocationPayload,
  tenantId: string
) {
  return supabase.from("locations").insert({
    ...payload,
    tenant_id: tenantId,
  });
}

export function archiveLocation(id: string) {
  return supabase
    .from("locations")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id);
}
