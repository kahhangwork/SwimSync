import { supabase } from "@/lib/supabase";

export { loadCalendarData } from "@/lib/calendarData";
export { fetchUnmarkedLessonCount } from "@/lib/unmarkedLessonCount";

const HEAD = { count: "exact", head: true } as const;
const WITH_COUNT = { count: "exact" } as const;

export const NAMES_SHOWN = 3;

export function countOverview() {
  return Promise.all([
    supabase.from("students").select("id", HEAD).eq("is_active", true),
    supabase.from("parent_tenants").select("parent_id", HEAD).eq("is_active", true),
    supabase.from("classes").select("id", HEAD).eq("is_active", true),
    supabase.from("coaches").select("id", HEAD).is("disabled_at", null),
    supabase.from("locations").select("id", HEAD).is("archived_at", null),
  ]);
}

export const loadUnassigned = () =>
  supabase
    .from("students")
    .select("full_name", WITH_COUNT)
    .eq("assignment_status", "unassigned")
    .eq("is_active", true)
    .order("full_name")
    .limit(NAMES_SHOWN);

const openInvoices = () =>
  supabase.from("invoices").select("parents(profiles(full_name))", WITH_COUNT).eq("status", "outstanding");

export const loadOverdue = () =>
  openInvoices().eq("is_overdue", true).is("paid_claimed_at", null).order("due_date").limit(NAMES_SHOWN);

export const loadClaimedPaid = () =>
  openInvoices().not("paid_claimed_at", "is", null).order("paid_claimed_at").limit(NAMES_SHOWN);

export const countPendingClaims = () =>
  supabase.from("student_claims").select("id", HEAD).eq("status", "pending");

export function loadTenant(tenantId: string) {
  return supabase
    .from("tenants")
    .select("id, join_code")
    .eq("id", tenantId)
    .maybeSingle();
}

export function loadBillingMonthsInput(tenantId: string, fromMonth: string) {
  return Promise.all([
    supabase.from("tenants").select("invoice_run_day").eq("id", tenantId).maybeSingle(),
    supabase
      .from("billing_periods")
      .select("billing_month, completed_at")
      .eq("tenant_id", tenantId),
    supabase
      .from("billing_runs")
      .select(
        "id, billing_month, ran_at, mode, status, sealed, invoices_created, unclaimed_billable, earlier_unbilled_month, blocking, unclaimed_students, message, error"
      )
      .eq("tenant_id", tenantId)
      .order("ran_at", { ascending: false })
      .limit(200),
    supabase
      .from("invoices")
      .select("billing_month")
      .eq("tenant_id", tenantId)
      .gte("billing_month", fromMonth)
      .order("billing_month", { ascending: false }),
  ]);
}
