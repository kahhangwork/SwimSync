
import { supabase } from "@/lib/supabase";
import type { RlsNullable, Rpc } from "@/lib/database.overrides";
import { monthBounds } from "@/lib/lessonDates";
import { readTableRows } from "@/lib/readTableRows";

export const unbilledSealedLessons = (tenantId: string) =>
  supabase.rpc("unbilled_sealed_lessons", { p_tenant: tenantId });

export const packageMonthFunding = (tenantId: string) =>
  supabase.rpc("package_month_funding", { p_tenant: tenantId });

export const writeOffParentBalance = (
  parentId: string,
  tenantId: string,
  reason: string
) =>
  supabase.rpc("write_off_parent_balance", {
    p_parent_id: parentId,
    p_tenant_id: tenantId,
    p_reason: reason,
  });

export const emailRewardEarnedBy = (invoiceId: string) =>
  supabase.functions.invoke("package-emails", { body: { type: "referral_reward", invoice_id: invoiceId } });

export const confirmInvoicePaid = (invoiceId: string) =>
  supabase.rpc("confirm_invoice_paid", { p_invoice_id: invoiceId });

export const markInvoiceNotReceived = (invoiceId: string, claimedAt: string) =>
  supabase.rpc("mark_invoice_not_received", { p_invoice_id: invoiceId, p_claimed_at: claimedAt });

export const changeInvoiceDueDate = (invoiceId: string, newDate: string, reason: string) =>
  supabase.rpc("change_invoice_due_date", {
    p_invoice_id: invoiceId,
    p_new_date: newDate,
    p_reason: reason,
  });

export { setClassPrice } from "@/lib/classPrice.rpc";

export type FamilyReview = RlsNullable<Rpc<"lesson_family_reviews">["Returns"][number], "parent_id" | "parent_name">;

function uuid(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
}

function lessonDay(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{3}-(0[1-9]|1[012])-\d{2}$/.test(value)) return false;
  const { start, end } = monthBounds(value.slice(0, 7));
  return value >= start && value <= end;
}

export function familyReviews(school: string) {
  return readTableRows<FamilyReview>((from, to) =>
    supabase.rpc("lesson_family_reviews", { p_school: school }, { count: "exact" })
      .order("lesson_day").order("student_id").order("lesson_session_id").range(from, to),
  row => {
    if (!row || !uuid(row.student_id) || !uuid(row.lesson_session_id) || !lessonDay(row.lesson_day) ||
      typeof row.student_name !== "string" || !row.student_name.trim() ||
      (row.parent_id === null ? row.parent_name !== null :
        !uuid(row.parent_id) || typeof row.parent_name !== "string" || !row.parent_name.trim())) {
      throw new Error("Incomplete family review");
    }
    return (row.student_id + "/" + row.lesson_session_id).toLowerCase();
  });
}
