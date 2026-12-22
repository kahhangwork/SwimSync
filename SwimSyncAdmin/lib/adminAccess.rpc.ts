import { can, permissionsFromRows, type AdminArea } from "./permissions";
import { supabase } from "./supabase";

export async function canStillView(tenantId: string, ...areas: AdminArea[]): Promise<boolean> {
  const { data, error } = await supabase.rpc("my_admin_permissions", { p_tenant: tenantId });
  if (error) return false;
  const now = permissionsFromRows(data);
  return areas.some((area) => can(now, area, "view"));
}
