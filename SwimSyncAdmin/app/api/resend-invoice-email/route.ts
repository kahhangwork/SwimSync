import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.overrides";

export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "") ?? "";
  const anonClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
  const { data: userData } = await anonClient.auth.getUser(token);
  if (!userData.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const invoiceId = body?.invoice_id;
  if (typeof invoiceId !== "string" || !/^[0-9a-f-]{36}$/i.test(invoiceId)) {
    return NextResponse.json({ error: "invoice_id is required" }, { status: 400 });
  }

  const { data: invoice } = await createAdminClient()
    .from("invoices")
    .select("tenant_id")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invoice?.tenant_id) {
    return NextResponse.json({ error: "No such invoice" }, { status: 404 });
  }

  const callerClient = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data: isTenantAdmin } = await callerClient.rpc("has_admin_area", {
    p_tenant: invoice.tenant_id,
    p_area: "billing",
    p_level: "edit",
  });
  if (isTenantAdmin !== true) {
    return NextResponse.json(
      { error: "Only this business's admin can resend its invoice emails" },
      { status: 403 }
    );
  }

  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server" },
      { status: 500 }
    );
  }

  let fnRes: Response;
  try {
    fnRes = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/generate-invoices`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cronSecret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ resend_invoice_email: invoiceId }),
      }
    );
  } catch (e) {
    return NextResponse.json(
      { error: "Could not reach the generate-invoices function", detail: String(e) },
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
