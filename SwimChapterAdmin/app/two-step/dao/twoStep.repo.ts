import { supabase } from "@/lib/supabase";

export async function hasSession(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return data.session !== null;
}

export function signOut() {
  return supabase.auth.signOut();
}
