
import { toWaNumber } from "@/lib/waMessage";
import { dayMonthLabel, invoiceTag } from "@/lib/invoiceTag";
import { formatSgStamp } from "@/lib/lessonDates";
import { DMY } from "../constants";
import type { DueDateChange, InvoiceRow, SearchField } from "../types";
import type { InvoiceSelectRow } from "../dao/invoices.repo";

export function formatBillingMonth(ym: string): string {
  const [year, month] = ym.split("-");
  return new Date(parseInt(year), parseInt(month) - 1, 1).toLocaleDateString(
    "en-SG",
    { month: "short", year: "numeric" }
  );
}

export function mapInvoiceRow(inv: InvoiceSelectRow): InvoiceRow {
  const nameList: string[] = [
    ...new Set(
      (inv.invoice_items ?? [])
        .map((item) => item.student_name ?? item.students?.full_name)
        .filter(Boolean)
    ),
  ] as string[];
  return {
    id: inv.id,
    billing_month: inv.billing_month,
    gross_amount: Number(inv.gross_amount),
    package_applied: Number(inv.package_applied),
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

export function filterInvoices(
  invoices: InvoiceRow[],
  searchField: SearchField,
  search: string,
  statusFilter: string
): InvoiceRow[] {
  const studentTerm = searchField === "student" ? search.trim() : "";
  return invoices.filter((inv) => {
    const matchStudent =
      studentTerm === "" ||
      inv.student_names.toLowerCase().includes(studentTerm.toLowerCase());
    const matchStatus =
      statusFilter === "All" ||
      (statusFilter === "Claimed"
        ? inv.status === "outstanding" && inv.paid_claimed_at !== null
        : inv.status.toLowerCase() === statusFilter.toLowerCase());
    return matchStudent && matchStatus;
  });
}

export function invoiceLink(inv: InvoiceRow): string {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://swimsync.sg";
  return `${base}/invoice/${inv.public_token}`;
}

export function matchingSearch(invoices: InvoiceRow[], searchField: SearchField, search: string): InvoiceRow[] {
  const term = search.trim().toLowerCase();
  return invoices.filter((i) =>
    (searchField === "parent" ? i.parent_name : i.student_names).toLowerCase().includes(term)
  );
}

export function coversSearch(loadedParentTerm: string, searchField: SearchField, search: string): boolean {
  const loaded = loadedParentTerm.toLowerCase();
  return loaded === "" || (searchField === "parent" && search.trim().toLowerCase().includes(loaded));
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
