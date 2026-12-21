
import { supabase } from "@/lib/supabase";

export function assignRole(profileId: string, roleId: string) {
  return supabase.rpc("assign_admin_role", { p_profile_id: profileId, p_role_id: roleId });
}
