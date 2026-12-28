import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";

type Session = { id: string };

const CLASS =
  "id, title, tenant_id, day_of_week, start_time, end_time, colour, category_id, is_active, locations(name, address, notes), coaches(profiles(full_name))";

export const fetchParent = (session: Session) =>
  supabase
    .from("parents")
    .select(
      `id, parent_tenant_balances(tenant_id, credit_balance), parent_students(students(id, full_name, date_of_birth, tenant_id, is_active, tenant_levels(label, note, tenant_level_skills(id, label, sort_order)), student_class_enrolments(is_active, enrolled_at, classes(${CLASS}))))` as const
    )
    .eq("profile_id", session.id)
    .single();

export const fetchSchools = (parentId: string) =>
  supabase
    .from("parent_tenants")
    .select(
      "tenant_id, is_active, referral_code, referral_code_disabled_at, tenants(display_name, contact_phone, referral_enabled, referral_discount_type, referral_discount_value, referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value)"
    )
    .eq("parent_id", parentId)
    .order("joined_at");

export const fetchTrials = (ids: string[], from: string) =>
  supabase
    .from("trial_bookings")
    .select(`student_id, session_date, classes(${CLASS})` as const)
    .in("student_id", ids)
    .is("cancelled_at", null)
    .gte("session_date", from);

export const fetchMakeups = (ids: string[], from: string) =>
  supabase
    .from("makeup_bookings")
    .select(
      `student_id, session_date, category_id, home_class_id, classes!makeup_bookings_class_id_fkey(${CLASS})` as const
    )
    .in("student_id", ids)
    .is("cancelled_at", null)
    .gte("session_date", from);

export const fetchNotices = (ids: string[], from: string) =>
  supabase
    .from("absence_notices")
    .select("id, student_id, class_id, session_date, source")
    .in("student_id", ids)
    .is("withdrawn_at", null)
    .gte("session_date", from);

export const fetchChargeTerms = (tenantIds: string[]) =>
  supabase
    .from("absence_charge_terms")
    .select("tenant_id, enabled, notice_hours")
    .in("tenant_id", tenantIds)
    .order("id", { ascending: false });

export const fetchMissDecision = (sessionId: string, studentId: string) =>
  supabase
    .from("absence_decisions")
    .select("reason")
    .eq("lesson_session_id", sessionId)
    .eq("student_id", studentId);

export const fetchHolidays = (tenantIds: string[], from: string, to: string) =>
  supabase
    .from("tenant_public_holidays")
    .select("tenant_id, holiday_date")
    .in("tenant_id", tenantIds)
    .gte("holiday_date", from)
    .lte("holiday_date", to);

export const fetchSessions = (classIds: string[], from: string, to: string) =>
  supabase
    .from("lesson_sessions")
    .select("class_id, session_date, start_time, end_time, off_schedule_reason, cancelled_at, cancellation_reason")
    .in("class_id", classIds)
    .gte("session_date", from)
    .lte("session_date", to);

export const PAST_LIMIT = 200;

export const fetchFutureHolidays = (ids: string[], today: string, through: string) =>
  supabase
    .from("attendance")
    .select("student_id, lesson_sessions!inner(class_id, session_date)", { count: "exact" })
    .in("student_id", ids)
    .eq("status", "holiday")
    .gt("lesson_sessions.session_date", today)
    .lte("lesson_sessions.session_date", through);

export const fetchPastLessons = (ids: string[], today: string) =>
  supabase
    .from("lesson_sessions")
    .select(
      "id, class_id, session_date, start_time, classes(title, colour, tenant_id), attendance!inner(student_id, status)"
    )
    .in("attendance.student_id", ids)
    .lte("session_date", today)
    .order("session_date", { ascending: false })
    .limit(PAST_LIMIT);

export const fetchGradeScales = (tenantIds: string[]) =>
  supabase.from("skill_grade_levels").select("id, tenant_id, rank, label").in("tenant_id", tenantIds).order("rank");

export const fetchSkillProgress = (ids: string[]) =>
  supabase.from("student_skill_progress").select("student_id, skill_id, grade_level_id").in("student_id", ids);

export const fetchClaims = (parentId: string) =>
  supabase
    .from("student_claims")
    .select("id, claimed_name, status, created_at")
    .eq("parent_id", parentId)
    .in("status", ["pending", "declined"])
    .is("dismissed_at", null)
    .order("created_at", { ascending: false });

export const fetchInvoices = (parentId: string) =>
  supabase
    .from("invoices")
    .select(
      "id, tenant_id, reference_number, billing_month, gross_amount, package_applied, referral_discount, credit_applied, balance_adjustment, net_amount, status, paid_at, paid_claimed_at, not_received_at, due_date, is_overdue, invoice_items(id, student_id, student_name, class_title, session_date, amount, attendance_status)"
    )
    .eq("parent_id", parentId)
    .order("billing_month", { ascending: false });

export const fetchPackages = (parentId: string) =>
  supabase
    .from("parent_packages")
    .select(
      "id, tenant_id, name, category_id, lesson_count, rate_per_lesson, total_value, amount_payable, discount_amount, status, offered_by, start_date, expires_on, no_expiry, requested_at, confirmed_at, paid_claimed_at, not_received_at, reference_number, holiday_extension_days, cancel_extension_days, carried_over_start, cancelled_at, student_id, class_categories(name)"
    )
    .eq("parent_id", parentId)
    .or("status.in.(pending,active),and(status.eq.cancelled,confirmed_at.not.is.null)")
    .order("requested_at", { ascending: false });

export const fetchProducts = (tenantIds: string[]) =>
  supabase
    .from("package_products")
    .select(
      "id, tenant_id, name, lesson_count, rate_per_lesson, validity_weeks, no_expiry, single_child, referral_discount_type, referral_discount_value, class_categories!package_products_category_id_fkey(name)"
    )
    .in("tenant_id", tenantIds)
    .eq("is_active", true)
    .order("lesson_count", { ascending: false });

export const fetchCreditNotes = (parentId: string) =>
  supabase
    .from("credit_notes")
    .select(
      "id, tenant_id, reference_number, amount, status, original_status, corrected_status, student_id, student_name, invoice_id, applied_to_invoice_id, invoice_items(session_date), credit_applications(invoice_id, amount, reversed_at)"
    )
    .eq("parent_id", parentId)
    .neq("status", "reversed")
    .order("issued_at", { ascending: false });

export const fetchRewards = (parentId: string) =>
  supabase.from("referral_rewards").select("tenant_id, expires_at").eq("parent_id", parentId).eq("status", "available");

export const fetchLessonInvoice = (sessionId: string, studentId: string) =>
  supabase
    .from("invoice_items")
    .select("amount, referral_discount, invoices(billing_month), credit_notes(amount, status), package_applications(reversed_at, parent_packages(student_id))")
    .eq("lesson_session_id", sessionId)
    .eq("student_id", studentId);

export const fetchLessonPackage = (sessionId: string, studentId: string) =>
  supabase
    .from("package_applications")
    .select("parent_packages(student_id)")
    .eq("lesson_session_id", sessionId)
    .eq("student_id", studentId)
    .is("reversed_at", null);

export const fetchItemPackages = (itemIds: string[]) =>
  supabase
    .from("package_applications")
    .select("invoice_item_id, parent_packages(name)")
    .in("invoice_item_id", itemIds)
    .is("reversed_at", null);

export const fetchInvoiceForPay = (id: string) =>
  supabase
    .from("invoices")
    .select(
      "net_amount, reference_number, status, paid_claimed_at, tenants(display_name, paynow_qr_url, paynow_uen, paynow_mobile)"
    )
    .eq("id", id)
    .single();

export const fetchPackageForPay = (id: string) =>
  supabase
    .from("parent_packages")
    .select(
      "amount_payable, reference_number, status, paid_claimed_at, tenants(display_name, paynow_qr_url, paynow_uen, paynow_mobile)"
    )
    .eq("id", id)
    .single();

export const insertPackageRequest = (parentId: string, productId: string, studentId: string | null) =>
  supabase
    .from("parent_packages")
    .insert({ parent_id: parentId, product_id: productId, student_id: studentId })
    .select("id")
    .single();

export function cancelPackageRequest(packageId: string, claimedAt: string | null) {
  const waiting = supabase
    .from("parent_packages")
    .update({ status: "cancelled" })
    .eq("id", packageId)
    .eq("status", "pending");
  return (claimedAt ? waiting.eq("paid_claimed_at", claimedAt) : waiting.is("paid_claimed_at", null)).select("id");
}

export const fetchSignupJoinCode = (session: Session) =>
  supabase.from("parents").select("id, signup_join_code").eq("profile_id", session.id).single();

export const fetchReferralTerms = (tenantId: string) =>
  supabase
    .from("tenants")
    .select("referral_enabled, referral_discount_type, referral_discount_value, referral_invoice_enabled, referral_invoice_discount_type, referral_invoice_discount_value")
    .eq("id", tenantId)
    .single();

export const clearSignupJoinCode = (parentId: string) =>
  supabase.from("parents").update({ signup_join_code: null }).eq("id", parentId);

export type ParentRow = DataOf<typeof fetchParent>;
export type StudentRow = NonNullable<ParentRow["parent_students"][number]["students"]>;
export type ClassRow = NonNullable<StudentRow["student_class_enrolments"][number]["classes"]>;
export type SchoolRow = DataOf<typeof fetchSchools>[number];
export type TrialRow = DataOf<typeof fetchTrials>[number];
export type MakeupRow = DataOf<typeof fetchMakeups>[number];
export type NoticeRow = DataOf<typeof fetchNotices>[number];
export type TermsRow = DataOf<typeof fetchChargeTerms>[number];
export type HolidayRow = DataOf<typeof fetchHolidays>[number];
export type SessionRow = DataOf<typeof fetchSessions>[number];
export type PastRow = DataOf<typeof fetchPastLessons>[number];
export type ScaleRow = DataOf<typeof fetchGradeScales>[number];
export type ProgressRow = DataOf<typeof fetchSkillProgress>[number];
export type ClaimRow = DataOf<typeof fetchClaims>[number];
export type InvoiceRow = DataOf<typeof fetchInvoices>[number];
export type PackageRow = DataOf<typeof fetchPackages>[number];
export type ProductRow = DataOf<typeof fetchProducts>[number];
export type CreditRow = DataOf<typeof fetchCreditNotes>[number];
export type RewardRow = DataOf<typeof fetchRewards>[number];
