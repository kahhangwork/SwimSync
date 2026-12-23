
import type { Summary } from "../types";

export type WagesState = "final" | "draft" | "run_payouts";

type InvoiceFigures = Pick<Summary, "revenue_invoiced" | "revenue_balance_adjustment" | "outstanding">;

export function invoicePayments(s: InvoiceFigures) {
  const { revenue_invoiced: invoiced, revenue_balance_adjustment: earlierDebt, outstanding } = s;
  if (invoiced === null || earlierDebt === null || outstanding === null) return null;
  const asked = invoiced + earlierDebt;
  const paid = Math.round((asked - outstanding) * 100) / 100;
  return asked > 0 ? { paid, outstanding, earlierDebt, paidShare: paid / asked } : null;
}

export function moneyOrDash(v: number | null): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const sign = v < 0 ? "-" : "";
  return `${sign}S$${Math.abs(v).toLocaleString("en-SG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatMonth(m: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return m;
  const [y, mo] = m.split("-").map(Number);
  const month = new Date(Date.UTC(y, mo - 1, 1)).toLocaleString("en-SG", {
    month: "long",
    timeZone: "UTC",
  });
  return `${month} ${y}`;
}
