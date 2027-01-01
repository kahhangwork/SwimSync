
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";

const TOKEN_RE = /^[0-9a-f]{32}$/;

export interface PublicInvoice {
  business_name: string;
  paynow_uen: string | null;
  paynow_mobile: string | null;
  reference: string;
  amount: number;
  billing_month: string;
  status: string;
  paid_claimed_at: string | null;
  due_date: string;
  is_overdue: boolean;
  payment_not_received: boolean;
  students: string[];
}

export function serializePublicInvoice(row: {
  net_amount: number;
  billing_month: string;
  status: string;
  paid_claimed_at: string | null;
  due_date: string;
  is_overdue: boolean | null;
  not_received_at: string | null;
  reference_number: string;
  tenants: unknown;
  invoice_items: unknown;
}): PublicInvoice {
  const tenantRaw = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
  const tenant = (tenantRaw ?? {}) as {
    display_name?: string;
    paynow_uen?: string | null;
    paynow_mobile?: string | null;
  };
  const items = (Array.isArray(row.invoice_items) ? row.invoice_items : []) as {
    student_name?: string | null;
  }[];

  const students = [
    ...new Set(
      items
        .map((i) => (i.student_name ?? "").trim().split(/\s+/)[0])
        .filter((n) => n !== ""),
    ),
  ];

  return {
    business_name: tenant.display_name ?? "",
    paynow_uen: tenant.paynow_uen ?? null,
    paynow_mobile: tenant.paynow_mobile ?? null,
    reference: row.reference_number,
    amount: row.net_amount,
    billing_month: row.billing_month,
    status: row.status,
    paid_claimed_at: row.paid_claimed_at,
    due_date: row.due_date,
    is_overdue: row.is_overdue === true,
    payment_not_received: row.not_received_at !== null,
    students,
  };
}

export async function lookupInvoice(
  db: SupabaseClient<Database>,
  token: string,
): Promise<PublicInvoice | null> {
  if (!TOKEN_RE.test(token)) return null;

  const { data, error } = await db
    .from("invoices")
    .select(
      "net_amount, billing_month, status, paid_claimed_at, reference_number, due_date, is_overdue, not_received_at, tenants(display_name, paynow_uen, paynow_mobile), invoice_items(student_name)",
    )
    .eq("public_token", token)
    .maybeSingle();

  if (error || !data) return null;
  return serializePublicInvoice(data);
}

export async function claimInvoice(
  db: SupabaseClient<Database>,
  token: string,
): Promise<{ paid_claimed_at: string } | null> {
  if (!TOKEN_RE.test(token)) return null;

  const { data, error } = await db
    .from("invoices")
    .select("id, status, paid_claimed_at")
    .eq("public_token", token)
    .maybeSingle();

  if (error || !data) return null;
  if (data.paid_claimed_at) return { paid_claimed_at: data.paid_claimed_at };
  if (data.status !== "outstanding") return null;

  const { data: updated, error: updErr } = await db
    .from("invoices")
    .update({ paid_claimed_at: new Date().toISOString() })
    .eq("id", data.id)
    .eq("public_token", token)
    .is("paid_claimed_at", null)
    .select("paid_claimed_at")
    .maybeSingle();

  if (updErr) return null;
  if (updated?.paid_claimed_at) return { paid_claimed_at: updated.paid_claimed_at };

  const { data: winner } = await db
    .from("invoices")
    .select("paid_claimed_at")
    .eq("id", data.id)
    .eq("public_token", token)
    .maybeSingle();
  return winner?.paid_claimed_at ? { paid_claimed_at: winner.paid_claimed_at } : null;
}
