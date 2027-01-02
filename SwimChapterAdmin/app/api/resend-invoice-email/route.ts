import { NextRequest, NextResponse } from "next/server";
import { requireArea } from "@/lib/adminManagementGate";

const NOT_YOURS = "Only this business's admin can resend its invoice emails";

export async function POST(req: NextRequest) {
  const gate = await requireArea(req, "billing", "edit", { noArea: NOT_YOURS, noSchool: NOT_YOURS });
  if (!gate.ok) return gate.response;

  const body = await req.json().catch(() => ({}));
  const invoiceId = body?.invoice_id;
  if (typeof invoiceId !== "string" || !/^[0-9a-f-]{36}$/i.test(invoiceId)) {
    return NextResponse.json({ error: "invoice_id is required" }, { status: 400 });
  }

  const { data: invoice } = await gate.adminClient
    .from("invoices")
    .select("tenant_id")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!invoice?.tenant_id) {
    return NextResponse.json({ error: "No such invoice" }, { status: 404 });
  }

  if (invoice.tenant_id !== gate.tenantId) {
    return NextResponse.json({ error: NOT_YOURS }, { status: 403 });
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
