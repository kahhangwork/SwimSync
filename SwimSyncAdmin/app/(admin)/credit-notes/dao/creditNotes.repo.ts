import { supabase } from "@/lib/supabase";

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadViewerProfile(userId: string) {
  return supabase
    .from("profiles")
    .select("role, tenant_id, admin_disabled_at")
    .eq("id", userId)
    .maybeSingle();
}
