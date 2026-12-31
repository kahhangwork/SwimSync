import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import { BAN_FOREVER } from "@/lib/adminManagementGate";
import { readTableRows } from "@/lib/readTableRows";

type Client = SupabaseClient<Database>;

export type LoginState = "blocked" | "allowed";

export type StaffMember = {
  id: string;
  email: string | null;
  name: string | null;
  role: "tenant_admin" | "coach";
  adminDisabled: boolean;
  coach: "none" | "active" | "disabled";
};

export type StaffLogin = {
  id: string;
  email: string | null;
  name: string | null;
  expected: LoginState;
  actual: LoginState | null;
  verified: boolean;
  adminDisabled: boolean;
  coach: StaffMember["coach"];
};

export type StaffLoginBatch = {
  success: true;
  suspended: boolean;
  total: number;
  rows: StaffLogin[];
  next: string | null;
};

const LASTING_BLOCK_MS = 365 * 24 * 60 * 60 * 1000;

const CORRECTIONS = 2;

export const FIX_BATCH = 4;
export const CHECK_BATCH = 30;

export function expectedLogin(
  staff: Pick<StaffMember, "role" | "adminDisabled" | "coach">,
  suspended: boolean
): LoginState {
  if (suspended) return "blocked";
  if (staff.role === "coach") return staff.coach === "disabled" ? "blocked" : "allowed";
  return staff.adminDisabled && staff.coach !== "active" ? "blocked" : "allowed";
}

async function readStaff(admin: Client, tenantId: string, ids?: string[]) {
  const [tenant, profiles, coaches] = await Promise.all([
    admin.from("tenants").select("id, suspended_at").eq("id", tenantId).single(),
    readTableRows((from, to) => {
      const query = admin
        .from("profiles")
        .select("id, email, full_name, role, admin_disabled_at", { count: "exact" })
        .eq("tenant_id", tenantId)
        .in("role", ["tenant_admin", "coach"]);
      return (ids ? query.in("id", ids) : query).order("id").range(from, to);
    }, row => row.id),
    readTableRows((from, to) => {
      const query = admin
        .from("coaches")
        .select("profile_id, disabled_at", { count: "exact" })
        .eq("tenant_id", tenantId);
      return (ids ? query.in("profile_id", ids) : query).order("profile_id").range(from, to);
    }, row => row.profile_id),
  ]);
  if (tenant.error || !tenant.data) throw new Error("The business could not be read.");

  const disabledAt = new Map(coaches.map(c => [c.profile_id, c.disabled_at]));
  const staff = profiles.map((p): StaffMember => ({
    id: p.id,
    email: p.email,
    name: p.full_name,
    role: p.role === "coach" ? "coach" : "tenant_admin",
    adminDisabled: p.admin_disabled_at !== null,
    coach: !disabledAt.has(p.id) ? "none" : disabledAt.get(p.id) === null ? "active" : "disabled",
  }));
  return { suspended: tenant.data.suspended_at !== null, staff };
}

async function readLogin(admin: Client, id: string): Promise<LoginState | null> {
  try {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (error || data?.user?.id !== id) return null;
    const until = data.user.banned_until;
    if (!until) return "allowed";
    const time = Date.parse(until);
    if (Number.isNaN(time)) return null;
    if (time <= Date.now()) return "allowed";
    return time > Date.now() + LASTING_BLOCK_MS ? "blocked" : null;
  } catch {
    return null;
  }
}

async function writeLogin(admin: Client, id: string, state: LoginState) {
  try {
    await admin.auth.admin.updateUserById(id, {
      ban_duration: state === "blocked" ? BAN_FOREVER : "none",
    });
  } catch {
    return;
  }
}

export async function settleStaffLogins(
  admin: Client,
  tenantId: string,
  { fix, after, ids }: { fix: boolean; after?: string | null; ids?: string[] }
): Promise<StaffLoginBatch> {
  const start = await readStaff(admin, tenantId, ids);
  const waiting = start.staff.filter(s => !after || s.id > after);
  const batch = waiting.slice(0, fix ? FIX_BATCH : CHECK_BATCH);
  const next = waiting.length > batch.length ? batch[batch.length - 1].id : null;
  if (batch.length === 0) {
    return { success: true, suspended: start.suspended, total: start.staff.length, rows: [], next };
  }

  const batchIds = batch.map(s => s.id);
  const wanted = new Map<string, LoginState>();
  const actual = new Map<string, LoginState | null>();
  for (const member of batch) {
    const state = expectedLogin(member, start.suspended);
    wanted.set(member.id, state);
    actual.set(member.id, await readLogin(admin, member.id));
    if (fix && actual.get(member.id) !== state) {
      await writeLogin(admin, member.id, state);
      actual.set(member.id, await readLogin(admin, member.id));
    }
  }

  let retried = false;
  const reread = async () => {
    try {
      return await readStaff(admin, tenantId, batchIds);
    } catch (cause) {
      if (retried) throw cause;
      retried = true;
      return readStaff(admin, tenantId, batchIds);
    }
  };
  let now = await reread();
  for (let round = 0; fix && round < CORRECTIONS; round++) {
    const changed = now.staff.filter(s => wanted.get(s.id) !== expectedLogin(s, now.suspended));
    if (changed.length === 0) break;
    for (const member of changed) {
      const state = expectedLogin(member, now.suspended);
      wanted.set(member.id, state);
      await writeLogin(admin, member.id, state);
      actual.set(member.id, await readLogin(admin, member.id));
    }
    now = await reread();
  }

  return {
    success: true,
    suspended: now.suspended,
    total: start.staff.length,
    rows: now.staff.map(member => {
      const expected = expectedLogin(member, now.suspended);
      const state = wanted.get(member.id) === expected ? actual.get(member.id) ?? null : null;
      return {
        id: member.id,
        email: member.email,
        name: member.name,
        expected,
        actual: state,
        verified: state === expected,
        adminDisabled: member.adminDisabled,
        coach: member.coach,
      };
    }),
    next,
  };
}

export async function settleStaffLogin(
  admin: Client,
  tenantId: string,
  profileId: string
): Promise<StaffLogin | null> {
  try {
    const { rows } = await settleStaffLogins(admin, tenantId, { fix: true, ids: [profileId] });
    return rows[0] ?? null;
  } catch {
    return null;
  }
}
