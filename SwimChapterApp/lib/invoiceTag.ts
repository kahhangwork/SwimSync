
import { formatSgDate } from "./lessonDates";

export type InvoiceTag = "Paid" | "Claimed" | "Overdue" | "Outstanding";

export function invoiceTag(inv: {
  status: string;
  paid_claimed_at: string | null;
  is_overdue: boolean | null;
}): InvoiceTag {
  if (inv.status !== "outstanding") return "Paid";
  if (inv.paid_claimed_at) return "Claimed";
  if (inv.is_overdue === true) return "Overdue";
  return "Outstanding";
}

export function dayMonthLabel(ymd: string): string {
  return formatSgDate(ymd, { day: "numeric", month: "short" });
}

export function nextSgDay(ymd: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) return ymd;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function dueLine(inv: {
  status: string;
  paid_claimed_at: string | null;
  is_overdue: boolean | null;
  due_date: string;
}): { text: string; overdue: boolean } | null {
  const tag = invoiceTag(inv);
  if (tag === "Paid") return null;
  return tag === "Overdue"
    ? { text: `Overdue — was due ${dayMonthLabel(inv.due_date)}`, overdue: true }
    : { text: `Due ${dayMonthLabel(inv.due_date)}`, overdue: false };
}
