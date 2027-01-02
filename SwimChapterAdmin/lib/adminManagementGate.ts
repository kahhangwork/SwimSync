import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import type { AdminArea } from "@/lib/permissions";


export type GateResult =
  | { ok: false; response: NextResponse }
  | {
      ok: true;
      callerId: string;
      tenantId: string;
      ownerProfileId: string | null;
      isOwner: boolean;
      adminClient: SupabaseClient<Database>;
      callerClient: SupabaseClient<Database>;
    };

async function gate(req: NextRequest): Promise<GateResult> {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "") ?? "";

  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );

  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role, tenant_id, admin_disabled_at")
    .eq("id", userData.user.id)
    .single();

  if (profile?.role !== "tenant_admin" || !profile.tenant_id) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            profile?.role === "platform_admin"
              ? "A platform admin belongs to no business — only a business's own admin can manage its admin accounts."
              : "Forbidden",
        },
        { status: 403 }
      ),
    };
  }

  if (profile.admin_disabled_at) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Your admin access has been suspended." },
        { status: 403 }
      ),
    };
  }

  const { data: tenant } = await adminClient
    .from("tenants")
    .select("owner_profile_id")
    .eq("id", profile.tenant_id)
    .single();

  return {
    ok: true,
    callerId: userData.user.id,
    tenantId: profile.tenant_id,
    ownerProfileId: tenant?.owner_profile_id ?? null,
    isOwner: tenant?.owner_profile_id === userData.user.id,
    adminClient,
    callerClient,
  };
}

export async function requireActiveAdmin(req: NextRequest): Promise<GateResult> {
  return gate(req);
}

export async function requireOwner(req: NextRequest): Promise<GateResult> {
  const result = await gate(req);
  if (!result.ok) return result;
  if (!result.isOwner) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Only the business owner may manage admin accounts." },
        { status: 403 }
      ),
    };
  }
  return result;
}

export async function requireArea(
  req: NextRequest,
  area: AdminArea,
  level: "view" | "edit"
): Promise<GateResult> {
  const result = await gate(req);
  if (!result.ok) return result;
  const { data: allowed } = await result.callerClient.rpc("has_admin_area", {
    p_tenant: result.tenantId,
    p_area: area,
    p_level: level,
  });
  if (allowed !== true) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Your role doesn't include this." },
        { status: 403 }
      ),
    };
  }
  return result;
}

export function refuseOwnerTarget(
  gate: Extract<GateResult, { ok: true }>,
  profileId: string
): NextResponse | null {
  if (profileId === gate.ownerProfileId && profileId !== gate.callerId) {
    return NextResponse.json(
      { error: "The business owner cannot be changed by another admin." },
      { status: 403 }
    );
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
