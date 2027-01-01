import { supabase } from "@/lib/supabase";
import type { DataOf } from "@/lib/database.overrides";

export const fetchLiveBalances = (parentId: string) => supabase.rpc("package_live_balances").eq("parent_id", parentId);

export const fetchLiveBalance = (packageId: string) => supabase.rpc("package_live_balances").eq("parent_package_id", packageId);

export const fetchClassPrices = () => supabase.rpc("my_class_prices");

export const fetchLessonBilling = () => supabase.rpc("lesson_billing_enabled", {});

export const fetchLessonFunding = (student: string, session: string) =>
  supabase.rpc("my_lesson_funding", { p_student: student, p_session: session });

export const fetchFamilyEstimates = (school: string, lessons: { student: string; class: string; day: string }[]) =>
  supabase.rpc("family_lesson_estimates", { p_school: school, p_lessons: lessons });

export const fetchLessonCoaches = (sessionIds: string[]) =>
  supabase.rpc("my_lesson_coaches", { p_session_ids: sessionIds });

export const fetchPackageUsage = (packageId: string) => supabase.rpc("package_usage", { p_package: packageId });

export const fetchReferrals = () => supabase.rpc("my_referrals");

export const claimInvoicePaid = (invoiceId: string) => supabase.rpc("claim_invoice_paid", { p_invoice_id: invoiceId });

export const claimPackagePaid = (packageId: string) => supabase.rpc("claim_package_paid", { p_package_id: packageId });

export const recordAbsence = (studentId: string, classId: string, date: string) =>
  supabase.rpc("record_absence_notice", { p_student_id: studentId, p_class_id: classId, p_session_date: date });

export const withdrawAbsence = (noticeId: string) =>
  supabase.rpc("withdraw_absence_notice", { p_notice_id: noticeId });

export const fetchMissCosts = (studentId: string, classIds: string[], dates: string[]) =>
  supabase.rpc("missed_lesson_costs", { p_student: studentId, p_classes: classIds, p_dates: dates });

export const dismissStudentClaim = (id: string) => supabase.rpc("dismiss_student_claim", { p_claim_id: id });

export const joinTenantByCode = (code: string) => supabase.rpc("join_tenant_by_code", { p_code: code });

export const fetchTimeline = (studentId: string) => supabase.rpc("student_timeline", { p_student_id: studentId });

export const fetchNewProgress = () => supabase.rpc("my_new_progress");

export const markProgressSeen = (studentId: string, updateIds: string[]) =>
  supabase.rpc("mark_progress_seen", { p_student_id: studentId, p_update_ids: updateIds });

export const closePrivacyNote = () => supabase.rpc("record_my_privacy", { p_accepted: false });

export type LiveBalanceRow = DataOf<typeof fetchLiveBalances>[number];
export type ClassPriceRow = DataOf<typeof fetchClassPrices>[number];
export type LessonCoachRow = DataOf<typeof fetchLessonCoaches>[number];
export type UsageRow = DataOf<typeof fetchPackageUsage>[number];
export type ReferralRow = DataOf<typeof fetchReferrals>[number];
type NullableFields<T, K extends keyof T> = Omit<T, K> & { [P in K]: T[P] | null };
export type EstimateRow = NullableFields<DataOf<typeof fetchFamilyEstimates>[number], "credit_id" | "price">;
export type MissRow = NullableFields<DataOf<typeof fetchMissCosts>[number], "deadline" | "notice_hours" | "told_in_time">;
