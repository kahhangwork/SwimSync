
import { supabase } from "@/lib/supabase";
import type { DataOf, RlsNullable, TablesInsert } from "@/lib/database.overrides";
import { ilikeContains } from "@/lib/tableSearch";
import { ROW_LIMIT } from "../constants";
import type { SearchField } from "../types";

type InvoiceSelected = DataOf<typeof fetchInvoices>[number];
type InvoiceParent = NonNullable<InvoiceSelected["parents"]>;
type InvoiceItem = InvoiceSelected["invoice_items"][number];
type InvoiceDueChange = InvoiceSelected["invoice_due_date_changes"][number];
export type InvoiceSelectRow = Omit<InvoiceSelected, "parents" | "invoice_items" | "invoice_due_date_changes"> & {
  parents: RlsNullable<InvoiceParent, "profiles"> | null;
  invoice_items: RlsNullable<InvoiceItem, "students">[];
  invoice_due_date_changes: RlsNullable<InvoiceDueChange, "profiles">[];
};
type UndeliveredSelected = DataOf<typeof fetchMayNotHaveArrived>[number];
type UndeliveredParent = NonNullable<UndeliveredSelected["parents"]>;
type UndeliveredProfile = NonNullable<UndeliveredParent["profiles"]>;
type UndeliveredParentEmbed = Omit<UndeliveredParent, "profiles"> & {
  profiles: UndeliveredProfile | UndeliveredProfile[] | null;
};
export type UndeliveredSelectRow = Omit<UndeliveredSelected, "parents"> & {
  parents: UndeliveredParentEmbed | UndeliveredParentEmbed[] | null;
};

export const getUser = () => supabase.auth.getUser();
export const getSession = () => supabase.auth.getSession();

export const fetchProfile = (userId: string) =>
  supabase
    .from("profiles")
    .select("role, tenant_id")
    .eq("id", userId)
    .maybeSingle();

export const fetchTenant = (tenantId: string) =>
  supabase
    .from("tenants")
    .select(
      "display_name, auto_invoice_enabled, invoice_run_day, invoice_payment_days, paynow_uen, paynow_mobile"
    )
    .eq("id", tenantId)
    .maybeSingle();

export const updateTenant = (
  tenantId: string,
  patch: Record<string, unknown>
) => supabase.from("tenants").update(patch).eq("id", tenantId);

export const fetchCoverageClasses = (tenantId: string) =>
  supabase
    .from("classes")
    .select("id, title, day_of_week, is_active, deactivated_at")
    .eq("tenant_id", tenantId);

export const fetchEnrolments = (classIds: string[]) =>
  supabase
    .from("student_class_enrolments")
    .select("class_id, student_id, is_active, enrolled_at, unenrolled_at")
    .in("class_id", classIds);

export const fetchSessions = (classIds: string[], start: string, end: string) =>
  supabase
    .from("lesson_sessions")
    .select("id, class_id, session_date")
    .in("class_id", classIds)
    .gte("session_date", start)
    .lte("session_date", end);

export const fetchTrialBookings = (
  classIds: string[],
  start: string,
  end: string
) =>
  supabase
    .from("trial_bookings")
    .select("class_id, student_id, session_date")
    .in("class_id", classIds)
    .is("cancelled_at", null)
    .gte("session_date", start)
    .lte("session_date", end);

export const fetchMakeupBookings = (
  classIds: string[],
  start: string,
  end: string
) =>
  supabase
    .from("makeup_bookings")
    .select("class_id, student_id, session_date")
    .in("class_id", classIds)
    .is("cancelled_at", null)
    .gte("session_date", start)
    .lte("session_date", end);

export const fetchAttendance = (sessionIds: string[]) =>
  supabase
    .from("attendance")
    .select("lesson_session_id, student_id")
    .in("lesson_session_id", sessionIds);

export const fetchStudentTenant = (studentId: string) =>
  supabase.from("students").select("tenant_id").eq("id", studentId).single();

export const insertSettlement = (payload: TablesInsert<"student_settlements">) =>
  supabase.from("student_settlements").insert(payload);

export const fetchPendingDebits = (tenantId: string) =>
  supabase
    .from("parent_tenant_balances")
    .select("parent_id, tenant_id, debit_balance, parents(profiles(full_name))")
    .eq("tenant_id", tenantId)
    .gt("debit_balance", 0);

export const fetchInvoices = (term: string, searchField: SearchField) => {
  const parentEmbed =
    term !== "" && searchField === "parent"
      ? "parents!inner(profiles!inner(full_name, phone))"
      : "parents(profiles(full_name, phone))";

  let query = supabase
    .from("invoices")
    .select(
      `id, billing_month, gross_amount, package_applied, credit_applied, balance_adjustment, net_amount, status, reference_number, public_token, reminded_at, paid_claimed_at, due_date, is_overdue, ${parentEmbed}, invoice_items(student_name, students(full_name)), invoice_due_date_changes(old_due_date, new_due_date, reason, changed_at, profiles(full_name))`
    )
    .order("generated_at", { ascending: false })
    .limit(ROW_LIMIT);

  if (term !== "" && searchField === "parent") {
    query = query.ilike("parents.profiles.full_name", ilikeContains(term));
  }

  return query;
};

export const updateInvoiceReminded = (invoiceId: string, stamp: string) =>
  supabase.from("invoices").update({ reminded_at: stamp }).eq("id", invoiceId);

export const fetchBillingPeriods = (tenantId: string) =>
  supabase
    .from("billing_periods")
    .select("billing_month, completed_at")
    .eq("tenant_id", tenantId);

export const fetchBillingRuns = (tenantId: string) =>
  supabase
    .from("billing_runs")
    .select(
      "id, billing_month, ran_at, mode, status, sealed, invoices_created, unclaimed_billable, earlier_unbilled_month, blocking, unclaimed_students, message, error, profiles(full_name)"
    )
    .eq("tenant_id", tenantId)
    .order("ran_at", { ascending: false })
    .limit(200);

export const fetchMayNotHaveArrived = (tenantId: string) =>
  supabase
    .from("invoices")
    .select(
      "id, billing_month, reference_number, invoice_email_claimed_at, parents(profiles(full_name))"
    )
    .eq("tenant_id", tenantId)
    .eq("invoice_email_state", "MAY_HAVE_SENT")
    .order("invoice_email_claimed_at", { ascending: true });

export const fetchInvoiceMonths = (tenantId: string, fromMonth: string) =>
  supabase
    .from("invoices")
    .select("billing_month")
    .eq("tenant_id", tenantId)
    .gte("billing_month", fromMonth)
    .order("billing_month", { ascending: false });

export const fetchClaimedStudentIds = (studentIds: string[]) =>
  supabase
    .from("parent_students")
    .select("student_id")
    .in("student_id", studentIds);

export const fetchLiveSettlements = (studentIds: string[]) =>
  supabase
    .from("student_settlements")
    .select("student_id, settled_through")
    .in("student_id", studentIds)
    .is("reversed_at", null);
