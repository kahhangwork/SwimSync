import { ADMIN_AREAS, ADMIN_LEVELS } from "@/lib/permissions";
import { readTableRows } from "@/lib/readTableRows";
import { supabase } from "@/lib/supabase";

function incomplete(): never {
  throw new Error("Incomplete role data. Please try again.");
}

function checkedId(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)) incomplete();
  return value;
}

export async function loadRoleData(tenantId: string) {
  checkedId(tenantId);
  const [roles, permissions, profiles] = await Promise.all([
    readTableRows((from, to) => supabase.from("tenant_roles")
      .select("id, name, standard_key", { count: "exact" })
      .eq("tenant_id", tenantId).order("name").order("id").range(from, to), row => {
      if (typeof row.name !== "string" || !row.name.trim() ||
        (row.standard_key !== null && typeof row.standard_key !== "string")) incomplete();
      return checkedId(row.id);
    }),
    readTableRows((from, to) => supabase.from("tenant_role_permissions")
      .select("role_id, area, level", { count: "exact" })
      .order("role_id").order("area").range(from, to), row => {
      if (!ADMIN_AREAS.includes(row.area) || !ADMIN_LEVELS.includes(row.level)) incomplete();
      return checkedId(row.role_id) + ":" + row.area;
    }),
    readTableRows((from, to) => supabase.from("profiles")
      .select("id, admin_role_id", { count: "exact" })
      .eq("tenant_id", tenantId).eq("role", "tenant_admin").not("admin_role_id", "is", null)
      .order("id").range(from, to), row => checkedId(row.id)),
  ]);
  const ids = new Set(roles.map(role => role.id));
  if (permissions.length !== ids.size * ADMIN_AREAS.length ||
    permissions.some(cell => !ids.has(cell.role_id))) incomplete();
  const holders = profiles.map(({ admin_role_id }) => {
    if (!admin_role_id || !ids.has(admin_role_id)) incomplete();
    return { admin_role_id };
  });
  return { roles, permissions, holders };
}

export function createRole(name: string, grid: Record<string, string>) {
  return supabase.rpc("create_role", { p_name: name, p_grid: grid });
}

export function updateRolePermissions(roleId: string, grid: Record<string, string>) {
  return supabase.rpc("update_role_permissions", { p_role_id: roleId, p_grid: grid });
}

export function renameRole(roleId: string, name: string) {
  return supabase.rpc("rename_role", { p_role_id: roleId, p_name: name });
}

export function deleteRole(roleId: string) {
  return supabase.rpc("delete_role", { p_role_id: roleId });
}
