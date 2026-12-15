
import { supabase } from "@/lib/supabase";

export function removeAdminRole(profileId: string) {
  return supabase.rpc("remove_admin_role", { p_profile_id: profileId });
}
