import { NextRequest, NextResponse } from "next/server";
import { requireBiller } from "@/lib/adminManagementGate";

export async function POST(req: NextRequest) {
  const gate = await requireBiller(req);
  if (!gate.ok) return gate.response;
  const isPlatformAdmin = gate.role === "platform_admin";

  const body = await req.json();
  const billing_month = body?.billing_month;
  if (!billing_month || !/^\d{4}-\d{2}$/.test(billing_month)) {
    return NextResponse.json(
      { error: "billing_month must be in YYYY-MM format" },
      { status: 400 }
    );
  }

  const tenantId = isPlatformAdmin ? body?.tenant_id : gate.tenantId;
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
        requested_by: gate.callerId,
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
