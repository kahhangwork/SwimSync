import { supabase } from "@/lib/supabase";

export function countMetrics() {
  return Promise.all([
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("assignment_status", "unassigned")
      .eq("is_active", true),
    supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("status", "outstanding"),
    supabase
      .from("credit_notes")
      .select("id", { count: "exact", head: true })
      .neq("status", "reversed"),
    supabase.from("coaches").select("id", { count: "exact", head: true }),
    supabase
      .from("classes")
      .select("id", { count: "exact", head: true })
      .eq("is_active", true),
    supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("is_active", false),
    supabase
      .from("invoices")
      .select("id", { count: "exact", head: true })
      .eq("is_overdue", true)
      .is("paid_claimed_at", null),
  ]);
}

export function loadUnassigned() {
  return supabase
    .from("students")
    .select("id, full_name, parent_students(parents(profiles(full_name)))")
    .eq("assignment_status", "unassigned")
    .eq("is_active", true)
    .order("full_name")
    .limit(5);
}

export function loadOutstandingInvoices() {
  return supabase
    .from("invoices")
    .select("id, billing_month, net_amount, paid_claimed_at, due_date, is_overdue, status, parents(profiles(full_name))")
    .eq("status", "outstanding")
    .order("generated_at", { ascending: false })
    .limit(5);
}

export function getAuthUser() {
  return supabase.auth.getUser();
}

export function loadProfileTenantId(userId: string) {
  return supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", userId)
    .maybeSingle();
}

export function loadTenant(tenantId: string) {
  return supabase
    .from("tenants")
    .select("id, display_name, join_code")
    .eq("id", tenantId)
    .maybeSingle();
}

export function renameTenant(tenantId: string, displayName: string) {
  return supabase
    .from("tenants")
    .update({ display_name: displayName, updated_at: new Date().toISOString() })
    .eq("id", tenantId);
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
