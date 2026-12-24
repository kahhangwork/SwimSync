import { supabase } from "@/lib/supabase";

export { loadCalendarData } from "@/lib/calendarData";
export { fetchUnmarkedLessonCount } from "@/lib/unmarkedLessonCount";

const HEAD = { count: "exact", head: true } as const;
const WITH_COUNT = { count: "exact" } as const;

export const NAMES_SHOWN = 3;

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

export const loadClaimedPackages = () =>
  supabase
    .from("parent_packages")
    .select("parents(profiles(full_name))", WITH_COUNT)
    .eq("status", "pending")
    .not("paid_claimed_at", "is", null)
    .order("paid_claimed_at")
    .limit(NAMES_SHOWN);

export const loadUnpaidFor = (month: string) =>
  supabase
    .from("invoices")
    .select("parent_id, net_amount", WITH_COUNT)
    .eq("billing_month", month)
    .eq("status", "outstanding");

export const countPendingClaims = () =>
  supabase.from("student_claims").select("id", HEAD).eq("status", "pending");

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
