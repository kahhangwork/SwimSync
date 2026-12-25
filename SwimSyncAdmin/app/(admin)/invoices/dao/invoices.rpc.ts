
import { supabase } from "@/lib/supabase";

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
