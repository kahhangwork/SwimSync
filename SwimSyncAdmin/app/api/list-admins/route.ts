import { NextRequest, NextResponse } from "next/server";
import { requireArea, type GateResult } from "@/lib/adminManagementGate";
import { ADMIN_AREAS, ADMIN_LEVELS } from "@/lib/permissions";
import { readTableRows } from "@/lib/readTableRows";
import type { AdminRow } from "@/app/(admin)/admins/types";

type Gate = Extract<GateResult, { ok: true }>;

function incomplete(): never {
  throw new Error("Incomplete admin list");
}

async function loadRoles({ callerClient, tenantId }: Gate) {
  const roles = await readTableRows((from, to) => callerClient.from("tenant_roles")
    .select("id, tenant_id, name, standard_key", { count: "exact" }).eq("tenant_id", tenantId)
    .order("id").range(from, to), row => {
    if (row.tenant_id !== tenantId || typeof row.name !== "string" ||
      (row.standard_key !== null && typeof row.standard_key !== "string")) incomplete();
    return row.id;
  });
  const permissions = [];
  for (let start = 0; start < roles.length; start += 100) {
    const ids = roles.slice(start, start + 100).map(role => role.id);
    const rows = await readTableRows((from, to) => callerClient.from("tenant_role_permissions")
      .select("role_id, area, level", { count: "exact" }).in("role_id", ids)
      .order("role_id").order("area").range(from, to), row => {
      if (!ids.includes(row.role_id) || !ADMIN_AREAS.includes(row.area) || !ADMIN_LEVELS.includes(row.level)) incomplete();
      return row.role_id + ":" + row.area;
    });
    if (rows.length !== ids.length * ADMIN_AREAS.length) incomplete();
    permissions.push(...rows.map(({ role_id, area, level }) => ({ role_id, area, level })));
  }
  return { roles: roles.map(({ id, name, standard_key }) => ({ id, name, standard_key })), permissions };
}

function loadProfiles({ adminClient, tenantId }: Gate) {
  return readTableRows((from, to) => adminClient.from("profiles")
    .select("id, tenant_id, role, full_name, email, phone, admin_disabled_at, admin_role_id, created_at", { count: "exact" })
    .eq("tenant_id", tenantId).eq("role", "tenant_admin")
    .order("created_at").order("id").range(from, to), row => {
    if (row.tenant_id !== tenantId || row.role !== "tenant_admin" ||
      typeof row.full_name !== "string" || typeof row.email !== "string" ||
      (row.phone !== null && typeof row.phone !== "string") ||
      (row.admin_disabled_at !== null && !Number.isFinite(Date.parse(row.admin_disabled_at)))) incomplete();
    return row.id;
  });
}

async function loadCoaches({ adminClient, tenantId }: Gate, profileIds: string[]) {
  const coaches = new Set<string>();
  for (let start = 0; start < profileIds.length; start += 100) {
    const ids = profileIds.slice(start, start + 100);
    const rows = await readTableRows((from, to) => adminClient.from("coaches")
      .select("tenant_id, profile_id", { count: "exact" })
      .eq("tenant_id", tenantId).in("profile_id", ids).order("profile_id").range(from, to), row => {
      if (row.tenant_id !== tenantId || !ids.includes(row.profile_id)) incomplete();
      return row.profile_id;
    });
    for (const row of rows) coaches.add(row.profile_id);
  }
  return coaches;
}

async function statusFor({ adminClient }: Gate, profileId: string): Promise<"active" | "invited"> {
  const { data, error } = await adminClient.auth.admin.getUserById(profileId);
  if (error || data?.user?.id !== profileId) incomplete();
  const last = data.user.last_sign_in_at;
  if (last == null) return "invited";
  if (!Number.isFinite(Date.parse(last))) incomplete();
  return "active";
}

export async function GET(req: NextRequest) {
  try {
    const gate = await requireArea(req, "admins", "view");
    if (!gate.ok) return gate.response;
    const [profiles, { roles, permissions }] = await Promise.all([loadProfiles(gate), loadRoles(gate)]);
    const roleIds = new Set(roles.map(role => role.id));
    const ids = profiles.map(profile => profile.id);
    if (!ids.includes(gate.callerId) || (gate.ownerProfileId !== null && !ids.includes(gate.ownerProfileId)) ||
      profiles.some(p => p.admin_role_id === null ? p.id !== gate.ownerProfileId : !roleIds.has(p.admin_role_id))) incomplete();
    const coachIds = await loadCoaches(gate, ids);
    const admins: AdminRow[] = [];
    for (let start = 0; start < profiles.length; start += 8) {
      admins.push(...await Promise.all(profiles.slice(start, start + 8).map(async (p): Promise<AdminRow> => ({
        id: p.id,
        fullName: p.full_name,
        email: p.email,
        phone: p.phone,
        isOwner: p.id === gate.ownerProfileId,
        isCoach: coachIds.has(p.id),
        status: p.admin_disabled_at ? "deactivated" : await statusFor(gate, p.id),
        roleId: p.admin_role_id,
      }))));
    }
    const current = await requireArea(req, "admins", "view");
    if (!current.ok) return current.response;
    if (current.callerId !== gate.callerId || current.tenantId !== gate.tenantId ||
      current.ownerProfileId !== gate.ownerProfileId) incomplete();
    if (current.ownerProfileId === null) {
      const { data, error } = await current.adminClient.from("tenants")
        .select("owner_profile_id").eq("id", current.tenantId).single();
      if (error || data?.owner_profile_id !== null) incomplete();
    }
    return NextResponse.json({ admins, callerIsOwner: gate.isOwner, roles, permissions },
      { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load admin accounts." }, { status: 503 });
  }
}
