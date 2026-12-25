
import { toWaNumber } from "@/lib/waMessage";
import { dayMonthLabel, invoiceTag } from "@/lib/invoiceTag";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY } from "../constants";
import type { DueDateChange, InvoiceRow } from "../types";
import type { InvoiceData } from "../types";

export function formatBillingMonth(ym: string): string {
  const [year, month] = ym.split("-");
  return new Date(parseInt(year), parseInt(month) - 1, 1).toLocaleDateString(
    "en-SG",
    { month: "short", year: "numeric" }
  );
}

export function mapInvoiceRow(inv: InvoiceData): InvoiceRow {
  const names = new Map<string, string>();
  for (const item of inv.invoice_items ?? []) {
    const label = item.student_name ?? item.students?.full_name;
    const id = item.student_id;
    if (label) names.set(JSON.stringify([id, label]), label);
  }
  const nameList = [...names.values()];
  return {
    id: inv.id,
    billing_month: inv.billing_month,
    gross_amount: Number(inv.gross_amount),
    package_applied: Number(inv.package_applied),
    referral_discount: Number(inv.referral_discount),
    credit_applied: Number(inv.credit_applied),
    balance_adjustment: Number(inv.balance_adjustment ?? 0),
    net_amount: Number(inv.net_amount),
    status: inv.status,
    parent_name: inv.parents?.profiles?.full_name ?? "—",
    student_names: nameList.join(", ") || "—",
    reference_number: inv.reference_number ?? "—",
    public_token: inv.public_token ?? "",
    reminded_at: inv.reminded_at ?? null,
    paid_claimed_at: inv.paid_claimed_at ?? null,
    not_received_at: inv.not_received_at ?? null,
    due_date: inv.due_date,
    is_overdue: inv.is_overdue === true,
    due_date_changes: (inv.invoice_due_date_changes ?? [])
      .map((c) => ({
        old_due_date: c.old_due_date,
        new_due_date: c.new_due_date,
        reason: c.reason ?? "",
        changed_at: c.changed_at,
        changed_by_name: c.profiles?.full_name ?? null,
      }))
      .sort((a, b) => a.changed_at.localeCompare(b.changed_at)),
    wa_number: toWaNumber(inv.parents?.profiles?.phone ?? null),
    raw_phone: inv.parents?.profiles?.phone ?? null,
    student_name_list: nameList,
  };
}

export function dueDateMoves(changes: DueDateChange[]): string[] {
  return changes.map(
    (c) =>
      `Due date moved ${formatSgStamp(c.changed_at, DMY)}: ` +
      `${dayMonthLabel(c.old_due_date)} → ${dayMonthLabel(c.new_due_date)} by ${c.changed_by_name || "an admin"}` +
      (c.reason.trim() ? ` — ${c.reason.trim()}` : "")
  );
}

export function invoiceDetails(
  inv: Pick<InvoiceRow, "status" | "paid_claimed_at" | "reminded_at" | "due_date_changes">
): string[] {
  const open = inv.status === "outstanding";
  return [
    ...(open && inv.paid_claimed_at ? [`Parent says paid ${formatSgStamp(inv.paid_claimed_at, DMY)}`] : []),
    ...(open && inv.reminded_at ? [`WhatsApp chat opened ${formatSgStamp(inv.reminded_at, DMY)}`] : []),
    ...dueDateMoves(inv.due_date_changes),
  ];
}

export function invoiceLink(inv: InvoiceRow): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://swimsync.sg";
  return `${base}/invoice/${inv.public_token}`;
}

export type MoneyLine = { amount: number; invoices: number };

export function outstandingSummary(invoices: InvoiceRow[]): {
  total: MoneyLine;
  overdue: MoneyLine;
  claimed: MoneyLine;
} {
  const open = invoices.filter((i) => i.status === "outstanding");
  const line = (rows: InvoiceRow[]): MoneyLine => ({
    amount: rows.reduce((sum, i) => sum + i.net_amount, 0),
    invoices: rows.length,
  });
  return {
    total: line(open),
    overdue: line(open.filter((i) => invoiceTag(i) === "Overdue")),
    claimed: line(open.filter((i) => invoiceTag(i) === "Claimed")),
  };
}
