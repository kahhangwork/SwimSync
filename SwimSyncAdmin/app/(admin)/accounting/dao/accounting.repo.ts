import { supabase } from "@/lib/supabase";

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadTenants() {
  return supabase.from("tenants").select("id, owner_profile_id");
}
