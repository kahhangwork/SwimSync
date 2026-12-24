
import { supabase } from "@/lib/supabase";
import { todayInSg } from "@/lib/lessonDates";
import type { Assert, DataOf, Extends, Rpc } from "@/lib/database.overrides";

export async function myTenantId(): Promise<string | null> {
  const { data: user } = await supabase.auth.getUser();
  if (!user.user) return null;
  const { data } = await supabase
    .from("profiles")
    .select("tenant_id")
    .eq("id", user.user.id)
    .single();
  return (data?.tenant_id as string | null) ?? null;
}

export type SuggestPackageStartArgs = {
  p_parent_id: string;
  p_product_id: string;
  p_student_id: string | null;
};
type _CheckSuggest = Assert<Extends<SuggestPackageStartArgs, Rpc<"suggest_package_start">["Args"]>>;
export async function fetchSuggestedStart(parentId: string, productId: string, studentId: string | null) {
  try {
    const args: SuggestPackageStartArgs = {
      p_parent_id: parentId,
      p_product_id: productId,
      p_student_id: studentId,
    };
    const { data, error: err } = await supabase.rpc("suggest_package_start", args);
    if (err || !data) return todayInSg();
    return String(data);
  } catch {
    return todayInSg();
  }
}

export async function fetchPreviewPrice(parentId: string, productId: string) {
  try {
    const { data, error: err } = await supabase.rpc("preview_package_price", {
      p_parent_id: parentId,
      p_product_id: productId,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (err || !row) return null;
    return {
      total: Number(row.total_value),
      discount: Number(row.discount_amount),
      payable: Number(row.amount_payable),
    };
  } catch {
    return null;
  }
}

export const extendPackageTo = (packageId: string, seenEnd: string, newEnd: string, reason: string) =>
  supabase.rpc("extend_package_to", {
    p_package_id: packageId,
    p_seen_end: seenEnd,
    p_new_end: newEnd,
    p_reason: reason,
  });

export const setPackageEndDateRemoved = (packageId: string, removed: boolean) =>
  supabase.rpc("set_package_end_date_removed", { p_package: packageId, p_removed: removed });

export const markPackageNotReceived = (packageId: string, claimedAt: string) =>
  supabase.rpc("mark_package_not_received", { p_package_id: packageId, p_claimed_at: claimedAt });

export type CreatePackageOfferArgs = {
  p_parent_id: string;
  p_product_id: string;
  p_start_date: string;
  p_student_id: string | null;
};
type _CheckOffer = Assert<Extends<CreatePackageOfferArgs, Rpc<"create_package_offer">["Args"]>>;
export const createPackageOffer = (args: CreatePackageOfferArgs) =>
  supabase.rpc("create_package_offer", args);

export type ReassignPackageChildArgs = { p_package: string; p_student: string };
type _CheckReassign = Assert<Extends<ReassignPackageChildArgs, Rpc<"reassign_package_child">["Args"]>>;
export const reassignPackageChild = (args: ReassignPackageChildArgs) =>
  supabase.rpc("reassign_package_child", args);

export type RecordCarriedOverPackageArgs = {
  p_parent: string;
  p_product: string;
  p_original_start: string;
  p_lessons_remaining: number;
  p_student: string | null;
};
type _CheckCarried = Assert<Extends<RecordCarriedOverPackageArgs, Rpc<"record_carried_over_package">["Args"]>>;
export const recordCarriedOverPackage = (args: RecordCarriedOverPackageArgs) =>
  supabase.rpc("record_carried_over_package", args);

export const renewalCandidates = () => supabase.rpc("package_renewal_candidates");
export type RenewalCandidateRow = DataOf<typeof renewalCandidates>[number];

export const invokePackageEmail = (body: Record<string, unknown>) =>
  supabase.functions.invoke("package-emails", { body });

export const recordPackageRefund = (
  packageId: string,
  amount: number,
  refundedOn: string,
  note: string
) =>
  supabase.rpc("record_package_refund", {
    p_package: packageId,
    p_amount: amount,
    p_refunded_on: refundedOn,
    p_note: note || null,
  });

export const reversePackageRefund = (refundId: string) =>
  supabase.rpc("reverse_package_refund", { p_refund: refundId });

export type DrawPreviewedLessonsArgs = {
  p_package: string;
  p_after: string | null;
  p_through: string | null;
  p_fingerprint: string;
};
type _CheckDraw = Assert<Extends<DrawPreviewedLessonsArgs, Rpc<"draw_previewed_lessons">["Args"]>>;
export const drawPreviewedLessons = (args: DrawPreviewedLessonsArgs) =>
  supabase.rpc("draw_previewed_lessons", args);
