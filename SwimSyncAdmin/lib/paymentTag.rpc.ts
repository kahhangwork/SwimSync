import { canStillView } from "./adminAccess.rpc";
import { supabase } from "./supabase";
import { isPaymentTag, type PaymentTag } from "./paymentTag";

export async function savePaymentTag(studentId: string, tag: PaymentTag): Promise<string | null> {
  const { error, status } = await supabase.rpc("set_student_payment_tag", { p_student_id: studentId, p_tag: tag });
  if (status === 0 || status === 408 || status >= 500) {
    return "The connection dropped, so this may not have saved. Reload to check.";
  }
  return error ? `Not saved. ${error.message}` : null;
}

export async function readPaymentTag(tenantId: string, studentId: string): Promise<PaymentTag | null> {
  const { data, error } = await supabase
    .from("student_payment_tags")
    .select("payment_tag")
    .eq("tenant_id", tenantId)
    .eq("student_id", studentId)
    .maybeSingle();
  if (error) return null;
  if (!data) return await canStillView(tenantId, "billing", "packages") ? "monthly" : null;
  return isPaymentTag(data.payment_tag) ? data.payment_tag : null;
}
