import { supabase } from "@/lib/supabase";

export function getSession() {
  return supabase.auth.getSession();
}

export function onAuthStateChange(
  cb: (event: string, session: unknown) => void
) {
  return supabase.auth.onAuthStateChange(cb as any); // db-any-ok: auth-callback
}

export function updatePassword(password: string) {
  return supabase.auth.updateUser({ password });
}

export function signOut() {
  return supabase.auth.signOut();
}
