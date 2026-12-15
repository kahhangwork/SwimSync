import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "") ?? "";
  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
  const { data: userData } = await callerClient.auth.getUser(token);
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const { data: profile } = await adminClient
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", userData.user.id)
    .single();

  const isTenantAdmin = profile?.role === "tenant_admin";
  const isPlatformAdmin = profile?.role === "platform_admin";
  if (!isTenantAdmin && !isPlatformAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (isTenantAdmin) {
    const asCaller = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    );
    const { data: mayBill } = await asCaller.rpc("has_admin_area", {
      p_tenant: profile!.tenant_id,
      p_area: "billing",
      p_level: "edit",
    });
    if (mayBill !== true) {
      return NextResponse.json({ error: "Your role doesn't include billing." }, { status: 403 });
    }
  }

  const body = await req.json();
  const billing_month = body?.billing_month;
  if (!billing_month || !/^\d{4}-\d{2}$/.test(billing_month)) {
    return NextResponse.json(
      { error: "billing_month must be in YYYY-MM format" },
      { status: 400 }
    );
  }

  const tenantId = isTenantAdmin ? profile!.tenant_id : body?.tenant_id;
  if (!tenantId) {
    return NextResponse.json(
      {
        error: isPlatformAdmin
          ? "tenant_id is required — a platform admin must name the business to bill"
          : "Your account is not attached to a business",
      },
      { status: 400 }
    );
  }

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server" },
      { status: 500 }
    );
  }

  const functionsUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/generate-invoices`;
  let fnRes: Response;
  try {
    fnRes = await fetch(functionsUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cronSecret}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        mode: "manual",
        billing_month,
        tenant_id: tenantId,
        requested_by: userData.user.id,
      }),
    });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          "Could not reach the generate-invoices function. Is it running? " +
          "Locally: `supabase functions serve generate-invoices --env-file supabase/functions/.env --no-verify-jwt`",
        detail: String(e),
      },
      { status: 502 }
    );
  }

  const result = await fnRes.json().catch(() => ({}));
  if (!fnRes.ok) {
    return NextResponse.json(
      { error: "Function returned an error", detail: result },
      { status: 502 }
    );
  }

  return NextResponse.json(result);
}
