import { supabase } from "@/lib/supabase";

export const updatePassword = (password: string) =>
  supabase.auth.updateUser({ password });
