import type { SignInWithPasswordCredentials } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

export const signInWithPassword = (credentials: SignInWithPasswordCredentials) =>
  supabase.auth.signInWithPassword(credentials);
