import { ADMIN_AREAS, ADMIN_LEVELS } from "@/lib/permissions";
import type { AdminRow } from "../types";
import { toRoleOptions } from "./adminRoles";

type AdminList = {
  admins: AdminRow[];
  callerIsOwner: boolean;
  roles: Parameters<typeof toRoleOptions>[0];
  permissions: Parameters<typeof toRoleOptions>[1];
};

function invalid(): never {
  throw new Error("Could not load admin accounts. Please try again.");
}

export function adminList(data: AdminList | null) {
  if (!data || typeof data.callerIsOwner !== "boolean" || !Array.isArray(data.admins) ||
    !Array.isArray(data.roles) || !Array.isArray(data.permissions)) invalid();
  const roles = new Set<string>();
  for (const role of data.roles) {
    if (typeof role.id !== "string" || !role.id || roles.has(role.id) || typeof role.name !== "string" ||
      (role.standard_key !== null && typeof role.standard_key !== "string")) invalid();
    roles.add(role.id);
  }
  const cells = new Set<string>();
  for (const p of data.permissions) {
    if (!roles.has(p.role_id) || !ADMIN_AREAS.some(a => a === p.area) || !ADMIN_LEVELS.some(l => l === p.level)) invalid();
    cells.add(JSON.stringify([p.role_id, p.area]));
  }
  if (cells.size !== data.permissions.length || cells.size !== roles.size * ADMIN_AREAS.length) invalid();
  const seen = new Set<string>();
  for (const row of data.admins) {
    if (!row.id || typeof row.id !== "string" || seen.has(row.id) ||
      typeof row.fullName !== "string" || typeof row.email !== "string" ||
      (row.phone !== null && typeof row.phone !== "string") ||
      typeof row.isOwner !== "boolean" || typeof row.isCoach !== "boolean" ||
      (row.roleId === null ? !row.isOwner : !roles.has(row.roleId)) ||
      (row.status !== "active" && row.status !== "invited" && row.status !== "deactivated")) invalid();
    seen.add(row.id);
  }
  return { admins: data.admins, isOwner: data.callerIsOwner, roles: toRoleOptions(data.roles, data.permissions) };
}
