import type { SignUpWithPasswordCredentials } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export const signUp = (credentials: SignUpWithPasswordCredentials) =>
  supabase.auth.signUp(credentials);
