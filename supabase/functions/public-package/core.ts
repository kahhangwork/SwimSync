
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../_shared/database.overrides.ts";

const TOKEN_RE = /^[0-9a-f]{32}$/;

export interface PublicPackage {
  business_name: string;
  paynow_uen: string | null;
  paynow_mobile: string | null;
  reference: string;
  amount: number;
  total_value: number;
  discount_amount: number;
  package_name: string;
  lesson_count: number;
  rate: number;
  start_date: string | null;
  valid_until_preview: string | null;
  no_expiry: boolean;
  status: string;
  paid_claimed_at: string | null;
  payment_not_received: boolean;
}

export function validUntilPreview(
  startDate: string | null,
  validityWeeks: number | null,
): string | null {
  if (!startDate || !validityWeeks) return null;
  const d = new Date(`${startDate}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + validityWeeks * 7);
  return d.toISOString().slice(0, 10);
}

export function serializePublicPackage(row: {
  reference_number: string;
  total_value: number;
  amount_payable: number;
  discount_amount: number;
  name: string;
  lesson_count: number;
  rate_per_lesson: number;
  start_date: string | null;
  carried_over_start: string | null;
  validity_weeks: number | null;
  no_expiry: boolean;
  status: string;
  paid_claimed_at: string | null;
  not_received_at: string | null;
  tenants: unknown;
}): PublicPackage {
  const anchor = row.carried_over_start ?? row.start_date;
  const tenantRaw = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
  const tenant = (tenantRaw ?? {}) as {
    display_name?: string;
    paynow_uen?: string | null;
    paynow_mobile?: string | null;
  };

  return {
    business_name: tenant.display_name ?? "",
    paynow_uen: tenant.paynow_uen ?? null,
    paynow_mobile: tenant.paynow_mobile ?? null,
    reference: row.reference_number,
    amount: row.amount_payable,
    total_value: row.total_value,
    discount_amount: row.discount_amount,
    package_name: row.name,
    lesson_count: row.lesson_count,
    rate: row.rate_per_lesson,
    start_date: anchor,
    valid_until_preview: row.no_expiry ? null : validUntilPreview(anchor, row.validity_weeks),
    no_expiry: row.no_expiry,
    status: row.status,
    paid_claimed_at: row.paid_claimed_at,
    payment_not_received: row.not_received_at !== null,
  };
}

export async function lookupPackage(
  db: SupabaseClient<Database>,
  token: string,
): Promise<PublicPackage | null> {
  if (!TOKEN_RE.test(token)) return null;

  const { data, error } = await db
    .from("parent_packages")
    .select(
      "reference_number, total_value, amount_payable, discount_amount, name, lesson_count, rate_per_lesson, start_date, carried_over_start, validity_weeks, no_expiry, status, paid_claimed_at, not_received_at, tenants(display_name, paynow_uen, paynow_mobile, suspended_at)",
    )
    .eq("public_token", token)
    .maybeSingle();

  if (error || !data) return null;

  const row = data;
  const tenantRaw = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
  if ((tenantRaw as { suspended_at?: string | null })?.suspended_at) return null;

  return serializePublicPackage(row);
}

export async function claimPackage(
  db: SupabaseClient<Database>,
  token: string,
): Promise<{ paid_claimed_at: string } | null> {
  if (!TOKEN_RE.test(token)) return null;

  const { data, error } = await db
    .from("parent_packages")
    .select("id, status, paid_claimed_at, tenants(suspended_at)")
    .eq("public_token", token)
    .maybeSingle();

  if (error || !data) return null;
  const row = data;
  const tenantRaw = Array.isArray(row.tenants) ? row.tenants[0] : row.tenants;
  if ((tenantRaw as { suspended_at?: string | null })?.suspended_at) return null;
  if (row.paid_claimed_at) return { paid_claimed_at: row.paid_claimed_at };
  if (row.status !== "pending") return null;

  const { data: updated, error: updErr } = await db
    .from("parent_packages")
    .update({ paid_claimed_at: new Date().toISOString() })
    .eq("id", row.id)
    .eq("public_token", token)
    .is("paid_claimed_at", null)
    .select("paid_claimed_at")
    .maybeSingle();

  if (updErr) return null;
  if (updated?.paid_claimed_at) {
    return { paid_claimed_at: updated.paid_claimed_at as string };
  }

  const { data: winner } = await db
    .from("parent_packages")
    .select("paid_claimed_at")
    .eq("id", row.id)
    .eq("public_token", token)
    .maybeSingle();
  return winner?.paid_claimed_at
    ? { paid_claimed_at: winner.paid_claimed_at as string }
    : null;
}
