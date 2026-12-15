import { supabase } from "@/lib/supabase";

export function signInWithPassword(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

export function loadProfileRole(userId: string) {
  return supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", userId)
    .single();
}

export function signOut() {
  return supabase.auth.signOut();
}
