import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase-admin";
import type { Database } from "@/lib/database.overrides";

export type PlatformGateResult =
  | { ok: false; response: NextResponse }
  | {
      ok: true;
      adminClient: SupabaseClient<Database>;
      callerClient: SupabaseClient<Database>;
    };

export async function requirePlatformAdmin(
  req: NextRequest,
  refusal: string
): Promise<PlatformGateResult> {
  const token = req.headers.get("authorization")?.replace("Bearer ", "") ?? "";
  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );

  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .single();
  if (profile?.role !== "platform_admin") {
    return { ok: false, response: NextResponse.json({ error: refusal }, { status: 403 }) };
  }
  return { ok: true, adminClient, callerClient };
}
