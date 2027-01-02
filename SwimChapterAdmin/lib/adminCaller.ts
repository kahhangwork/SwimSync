import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase-admin";
import type { Database } from "@/lib/database.overrides";

export const CODE_FIRST = "Sign in again and enter the code from your authenticator app, then try again.";

export type Refused = { ok: false; response: NextResponse };

export type Caller = {
  ok: true;
  callerId: string;
  adminClient: SupabaseClient<Database>;
  callerClient: SupabaseClient<Database>;
};

export type AdminCaller = Caller & { role: "platform_admin" | "tenant_admin" | null; tenantId: string | null };

export function refuse(error: string, status = 403): Refused {
  return { ok: false, response: NextResponse.json({ error }, { status }) };
}

async function signedIn(req: NextRequest): Promise<Refused | Caller> {
  const token = req.headers.get("authorization")?.replace("Bearer ", "") ?? "";
  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data } = await callerClient.auth.getUser(token);
  if (!data.user) return refuse("Unauthorized", 401);
  return { ok: true, callerId: data.user.id, adminClient: createAdminClient(), callerClient };
}

async function notAdmin({ callerClient }: Caller, refusal: string): Promise<Refused> {
  const { data: passed, error } = await callerClient.rpc("two_step_passed");
  return refuse(!error && passed === false ? CODE_FIRST : refusal);
}

export async function platformCaller(req: NextRequest, refusal: string): Promise<Refused | Caller> {
  const caller = await signedIn(req);
  if (!caller.ok) return caller;
  const { data: isPlatform } = await caller.callerClient.rpc("is_platform_admin");
  if (isPlatform !== true) return notAdmin(caller, refusal);
  return caller;
}

export async function adminCaller(req: NextRequest): Promise<Refused | AdminCaller> {
  const caller = await signedIn(req);
  if (!caller.ok) return caller;
  const { data: profile } = await caller.adminClient
    .from("profiles")
    .select("role, tenant_id, admin_disabled_at")
    .eq("id", caller.callerId)
    .single();

  if (profile?.role === "platform_admin") {
    const { data: isPlatform } = await caller.callerClient.rpc("is_platform_admin");
    if (isPlatform !== true) return notAdmin(caller, "Forbidden");
    return { ...caller, role: profile.role, tenantId: null };
  }
  if (profile?.role === "tenant_admin" && profile.tenant_id) {
    if (profile.admin_disabled_at) return refuse("Your admin access has been suspended.");
    const { data: isAdmin } = await caller.callerClient.rpc("is_tenant_admin", { p_tenant_id: profile.tenant_id });
    if (isAdmin !== true) return notAdmin(caller, "Forbidden");
    return { ...caller, role: profile.role, tenantId: profile.tenant_id };
  }
  return { ...caller, role: null, tenantId: null };
}
