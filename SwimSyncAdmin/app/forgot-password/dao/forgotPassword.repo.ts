import { supabase } from "@/lib/supabase";

export function sendResetEmail(email: string, redirectTo: string) {
  return supabase.auth.resetPasswordForEmail(email, { redirectTo });
}
