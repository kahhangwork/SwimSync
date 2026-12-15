import { supabase } from "@/lib/supabase";

export const resetPasswordForEmail = (email: string, options: { redirectTo: string }) =>
  supabase.auth.resetPasswordForEmail(email, options);
