import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";
import { BAN_FOREVER } from "@/lib/adminManagementGate";

export type SuspendTenantResponse = {
  success: true;
  banned: number;
};

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.replace("Bearer ", "") ?? "";

  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );

  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .single();
  if (profile?.role !== "platform_admin") {
    return NextResponse.json(
      { error: "Only the platform admin may suspend a business" },
      { status: 403 }
    );
  }

  const { tenantId } = await req.json();
  if (!tenantId) {
    return NextResponse.json({ error: "tenantId is required" }, { status: 400 });
  }

  const { error: rpcErr } = await callerClient.rpc("suspend_tenant", {
    p_tenant_id: tenantId,
  });
  if (rpcErr) {
    return NextResponse.json({ error: rpcErr.message }, { status: 400 });
  }

  const { data: staff, error: staffErr } = await adminClient
    .from("profiles")
    .select("id, email, role")
    .eq("tenant_id", tenantId)
    .in("role", ["tenant_admin", "coach"]);
  if (staffErr) {
    return NextResponse.json(
      {
        error:
          "The business was suspended, but the staff list could not be read " +
          "so no logins were blocked — press Suspend again to finish.",
      },
      { status: 500 }
    );
  }

  const stillLive: string[] = [];
  for (const s of staff ?? []) {
    const { error: banErr } = await adminClient.auth.admin.updateUserById(
      s.id,
      { ban_duration: BAN_FOREVER }
    );
    const { data: after } = await adminClient.auth.admin.getUserById(s.id);
    const bannedUntil = (after?.user as { banned_until?: string } | undefined)
      ?.banned_until;
    const banStuck = !!bannedUntil && new Date(bannedUntil) > new Date();
    if (banErr || !banStuck) stillLive.push(s.email ?? s.id);
  }

  if (stillLive.length > 0) {
    return NextResponse.json(
      {
        error:
          `The business was suspended, but blocking these staff logins failed: ` +
          `${stillLive.join(", ")} — press Suspend again to finish.`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json<SuspendTenantResponse>({ success: true, banned: (staff ?? []).length });
}
