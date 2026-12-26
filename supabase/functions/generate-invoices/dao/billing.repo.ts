
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";
import { readAllIn, readPaged } from "./paging.ts";

type Db = SupabaseClient<Database>;

export function listTenantIds(supabase: Db) {
  return readPaged(() => supabase.from("tenants").select("id", { count: "exact" }), "id", "tenants");
}

export function readTenantSettings(supabase: Db, tenantId: string) {
  return supabase
    .from("tenants")
    .select("auto_invoice_enabled, invoice_run_day, suspended_at")
    .eq("id", tenantId)
    .maybeSingle();
}

export function readBillingPeriod(supabase: Db, billingMonth: string, tenantId: string) {
  return supabase
      .from("billing_periods")
      .select("billing_month")
      .eq("billing_month", billingMonth)
      .eq("tenant_id", tenantId)
      .maybeSingle();
}

export async function readClasses(supabase: Db, tenantId: string) {
  const data = await readPaged(() => supabase.from("classes")
    .select("id, title, price_per_lesson, day_of_week, start_time, is_active, deactivated_at, coaches(profiles(full_name))", { count: "exact" })
    .eq("tenant_id", tenantId), "id", "classes");
  return { data, error: null as { message: string } | null };
}

export function readMakeups(supabase: Db, tenantId: string, monthStart: string, monthEnd: string) {
  return readPaged(
      () =>
        supabase
          .from("makeup_bookings")
          .select("id, student_id, class_id, session_date, home_class_id", { count: "exact" })
          .eq("tenant_id", tenantId)
          .is("cancelled_at", null)
          .gte("session_date", monthStart)
          .lte("session_date", monthEnd),
      "id",
      "makeup_bookings"
    );
}

export function readClassRates(supabase: Db, classes: readonly { id: string }[] | null) {
  return readAllIn(
      (classes ?? []).map((c) => c.id as string),
      (ids) =>
        supabase
          .from("class_rates")
          .select("id, class_id, price_per_lesson, paid_coach_id, effective_from", { count: "exact" })
          .in("class_id", ids),
      "class_rates"
    );
}

export async function readTrialRates(supabase: Db, tenantId: string) {
  const data = await readPaged(() => supabase.from("trial_rates")
    .select("id, category_id, rate, effective_from", { count: "exact" })
    .eq("tenant_id", tenantId), "id", "trial_rates");
  return { data, error: null as { message: string } | null };
}

export function readSessionsIn(supabase: Db, classIds: string[], monthStart: string, monthEnd: string) {
  return readAllIn(
      classIds,
      (ids) =>
        supabase
          .from("lesson_sessions")
          .select("id, class_id, session_date, cancelled_at", { count: "exact" })
          .in("class_id", ids)
          .gte("session_date", monthStart)
          .lte("session_date", monthEnd),
      "lesson_sessions"
    );
}

export function readBookingsIn(supabase: Db, classIds: string[], monthStart: string, monthEnd: string) {
  return readAllIn(
      classIds,
      (ids) =>
        supabase
          .from("trial_bookings")
          .select("id, class_id, student_id, session_date, category_id", { count: "exact" })
          .in("class_id", ids)
          .is("cancelled_at", null)
          .gte("session_date", monthStart)
          .lte("session_date", monthEnd),
      "trial_bookings"
    );
}

export function readEnrolmentsIn(supabase: Db, classIds: string[]) {
  return readAllIn(
      classIds,
      (ids) =>
        supabase
          .from("student_class_enrolments")
          .select("id, class_id, student_id, enrolled_at, unenrolled_at, is_active", { count: "exact" })
          .in("class_id", ids),
      "student_class_enrolments"
    );
}

export function readAttendanceIn(supabase: Db, sessionIds: string[]) {
  return readAllIn(
      sessionIds,
      (ids) =>
        supabase
          .from("attendance")
          .select("id, lesson_session_id, student_id, status", { count: "exact" })
          .in("lesson_session_id", ids),
      "attendance"
    );
}

export function readDecisionsIn(supabase: Db, tenantId: string, ids: string[]) {
  return supabase.rpc("billing_lesson_decisions", { p_tenant_id: tenantId, p_attendance_ids: ids }, { count: "exact" });
}

export function readParentStudentsIn(supabase: Db, studentIds: string[]) {
  return readAllIn(
      studentIds,
      (ids) =>
        supabase
          .from("parent_students")
          .select("id, parent_id, student_id", { count: "exact" })
          .in("student_id", ids),
      "parent_students"
    );
}

export function readStudentNamesIn(supabase: Db, studentIds: string[]) {
  return readAllIn(
      studentIds,
      (ids) =>
        supabase.from("students").select("id, full_name", { count: "exact" }).in("id", ids),
      "students"
    );
}

export function readSettlementsIn(supabase: Db, tenantId: string, studentIds: string[]) {
  return readAllIn(
      studentIds,
      (ids) =>
        supabase
          .from("student_settlements")
          .select("id, student_id, settled_through", { count: "exact" })
          .eq("tenant_id", tenantId)
          .in("student_id", ids)
          .is("reversed_at", null),
      "student_settlements"
    );
}

export async function readUnsettledNames(supabase: Db, unsettled: readonly { student_id: string }[]) {
  return { data: await readStudentNamesIn(supabase, unsettled.map((u) => u.student_id)) };
}

export async function readDrawnChunk(supabase: Db, itemSessionIds: string[], i: number) {
  try {
    const data = await readAllIn(itemSessionIds.slice(i, i + 200), (ids) =>
      supabase.from("package_applications").select("id, lesson_session_id, student_id", { count: "exact" })
        .in("lesson_session_id", ids).is("reversed_at", null), "package_applications");
    return { data, error: null };
  } catch (error) {
    return { data: null, error: { message: String(error) } };
  }
}

export function readExistingInvoices(supabase: Db, tenantId: string, billingMonth: string) {
  return readPaged(
          () =>
            supabase
              .from("invoices")
              .select("id, parent_id", { count: "exact" })
              .eq("tenant_id", tenantId)
              .eq("billing_month", billingMonth),
          "id",
          "invoices (already billed)"
        );
}

export async function sealBillingMonth(supabase: Db, tenantId: string, billingMonth: string, invoicesCreated: number) {
  const mode = await supabase.rpc("lesson_billing_enabled");
  if (mode.error || typeof mode.data !== "boolean") return false;
  if (mode.data) {
    const { data, error } = await supabase.rpc("seal_billing_month", { p_tenant_id: tenantId, p_billing_month: billingMonth });
    return !error && data === true;
  }
  const result = await supabase.from("billing_periods").upsert(
      {
        tenant_id: tenantId,
        billing_month: billingMonth,
        invoices_issued: invoicesCreated,
        notes:
          invoicesCreated === 0
            ? "No billable sessions found for this month."
            : `All ${invoicesCreated} invoice(s) generated successfully.`,
      },
      { onConflict: "tenant_id,billing_month", ignoreDuplicates: true }
    );
  if (result.error) return false;
  const { data, error } = await readBillingPeriod(supabase, billingMonth, tenantId);
  return !error && data?.billing_month === billingMonth;
}
