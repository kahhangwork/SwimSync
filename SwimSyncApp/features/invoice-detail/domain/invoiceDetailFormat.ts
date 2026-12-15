import { formatSgStamp } from "@/lib/lessonDates";
import { invoiceTag } from "@/lib/invoiceTag";
import type { InvoiceItem, InvoiceDetail } from "../types";
import type { AppliedCreditNoteRow, InvoiceRow } from "../dao/invoiceDetail.repo";

export function formatBillingMonth(ym: string): string {
  const [year, month] = ym.split("-");
  const date = new Date(parseInt(year), parseInt(month) - 1, 1);
  return date.toLocaleDateString("en-SG", { month: "long", year: "numeric" });
}

export function formatDate(dateStr: string): string {
  return formatSgStamp(dateStr, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function capitalize(str: string): string {
  return str.charAt(0).toUpperCase() + str.slice(1).replace(/_/g, " ");
}

export function invoiceDetailOf(
  inv: InvoiceRow,
  cns: AppliedCreditNoteRow[] | null,
  funded: Map<string, string>,
  coachId: string | null
): InvoiceDetail {
  return {
    id: inv.id,
    reference_number: inv.reference_number ?? null,
    billing_month: inv.billing_month,
    business_name:
      (Array.isArray(inv.tenants)
        ? inv.tenants[0]
        : inv.tenants)?.display_name ?? "Your coach",
    gross_amount: Number(inv.gross_amount),
    package_applied: Number(inv.package_applied ?? 0),
    credit_applied: Number(inv.credit_applied),
    balance_adjustment: Number(inv.balance_adjustment ?? 0),
    net_amount: Number(inv.net_amount),
    status: inv.status,
    generated_at: inv.generated_at,
    paid_at: inv.paid_at,
    paid_claimed_at: inv.paid_claimed_at ?? null,
    due_date: inv.due_date,
    is_overdue: inv.is_overdue === true,
    items: (inv.invoice_items ?? [])
      .map((item) => ({
        id: item.id,
        student_name: item.student_name ?? item.students?.full_name ?? "—",
        class_title: item.class_title,
        session_date: item.session_date,
        attendance_status: item.attendance_status,
        amount: Number(item.amount),
        funded_by: funded.get(item.id) ?? null,
      }))
      .sort((a: InvoiceItem, b: InvoiceItem) =>
        a.session_date.localeCompare(b.session_date)
      ),
    credit_notes: (cns ?? []).map((cn) => ({
      ...cn,
      amount: Number(cn.amount),
    })),
    coach_id: coachId,
  };
}

export function statusLabelOf(invoice: Pick<InvoiceDetail, "status" | "paid_claimed_at" | "is_overdue">): string {
  return invoiceTag(invoice);
}
