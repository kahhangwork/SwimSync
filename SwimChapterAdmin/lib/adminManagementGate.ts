import type { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminCaller, refuse, type AdminCaller, type Refused } from "@/lib/adminCaller";
import type { Database } from "@/lib/database.overrides";
import type { AdminArea } from "@/lib/permissions";

export type GateResult =
  | Refused
  | (Omit<AdminCaller, "role" | "tenantId"> & {
      tenantId: string;
      ownerProfileId: string | null;
      isOwner: boolean;
    });

const NO_SCHOOL = "A platform admin belongs to no business — only a business's own admin can manage its admin accounts.";

async function gate(req: NextRequest, noSchool = NO_SCHOOL): Promise<GateResult> {
  const caller = await adminCaller(req);
  if (!caller.ok) return caller;
  const { role, tenantId, ...rest } = caller;
  if (!tenantId) return refuse(role === "platform_admin" ? noSchool : "Forbidden");

  const { data: tenant } = await rest.adminClient
    .from("tenants")
    .select("owner_profile_id")
    .eq("id", tenantId)
    .single();
  const ownerProfileId = tenant?.owner_profile_id ?? null;
  return { ...rest, tenantId, ownerProfileId, isOwner: ownerProfileId === rest.callerId };
}

async function mayUse(callerClient: SupabaseClient<Database>, tenantId: string, area: AdminArea, level: "view" | "edit") {
  const { data } = await callerClient.rpc("has_admin_area", { p_tenant: tenantId, p_area: area, p_level: level });
  if (data !== true) return false;
  return true;
}

export async function requireActiveAdmin(req: NextRequest): Promise<GateResult> {
  return gate(req);
}

export async function requireOwner(req: NextRequest): Promise<GateResult> {
  const result = await gate(req);
  if (!result.ok) return result;
  return result.isOwner ? result : refuse("Only the business owner may manage admin accounts.");
}

export async function requireArea(
  req: NextRequest,
  area: AdminArea,
  level: "view" | "edit",
  words: { noArea?: string; noSchool?: string } = {}
): Promise<GateResult> {
  const result = await gate(req, words.noSchool);
  if (!result.ok) return result;
  if (await mayUse(result.callerClient, result.tenantId, area, level)) return result;
  return refuse(words.noArea ?? "Your role doesn't include this.");
}

export async function requireBiller(req: NextRequest): Promise<Refused | AdminCaller> {
  const caller = await adminCaller(req);
  if (!caller.ok || caller.role === "platform_admin") return caller;
  if (!caller.tenantId) return refuse("Forbidden");
  if (await mayUse(caller.callerClient, caller.tenantId, "billing", "edit")) return caller;
  return refuse("Your role doesn't include billing.");
}

export function refuseOwnerTarget(
  gate: Extract<GateResult, { ok: true }>,
  profileId: string
): NextResponse | null {
  if (profileId === gate.ownerProfileId && profileId !== gate.callerId) {
    return refuse("The business owner cannot be changed by another admin.").response;
  }
  return null;
}

export const BAN_FOREVER = "876000h";

export async function isPureAdmin(
  adminClient: SupabaseClient<Database>,
  profileId: string
): Promise<boolean> {
  const { data } = await adminClient
    .from("coaches")
    .select("id")
    .eq("profile_id", profileId)
    .maybeSingle();
  return !data;
}
