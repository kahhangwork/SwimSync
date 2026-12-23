import type { BillingMonthRow } from "@/lib/billingMonths";
import { addDays } from "@/lib/calendarLessons";
import { formatSgDate, formatSgStamp, monthBounds } from "@/lib/lessonDates";
import { dayMonthLabel, nextSgDay } from "@/lib/invoiceTag";
import type { UndeliveredEmail } from "./undeliveredEmails";
import type { OrphanLine } from "../types";
import type { BillingTerms } from "./useBillingTerms";

export const longMonth = (month: string) => formatSgDate(`${month}-01`, { month: "long", year: "numeric" });

export const opensOn = (month: string) => nextSgDay(monthBounds(month).end);

export function generateDisabled(month: string, latestBillableMonth: string, generating: boolean): boolean {
  return generating || month > latestBillableMonth;
}

export function monthStatus(opts: { month: string; ended: boolean; completedAt: string | null; rowsLoaded: boolean; rowsFailed: boolean }): string {
  if (!opts.ended) return `Opens for billing on ${dayMonthLabel(opensOn(opts.month))}`;
  if (opts.completedAt) return `Closed on ${formatSgStamp(opts.completedAt, { day: "numeric", month: "short" })}`;
  if (opts.rowsFailed) return "Could not check if this month is closed";
  return opts.rowsLoaded ? "Open for billing" : "Checking…";
}

export function dueNote(opts: { month: string; ended: boolean; today: string; terms: BillingTerms | null }): string | null {
  const { month, ended, today, terms } = opts;
  if (!terms) return null;
  const billed = ended ? today : addDays(opensOn(month), terms.runDay - 1);
  return `Due by ${dayMonthLabel(addDays(billed, terms.paymentDays))} if you bill ${ended ? "today" : `on ${dayMonthLabel(billed)}`}`;
}

export function splitMonths(rows: BillingMonthRow[], undelivered: UndeliveredEmail[], recordedLater: OrphanLine[]) {
  const waiting = new Set([...undelivered.map((u) => u.billingMonth), ...recordedLater.map((o) => o.billing_month)]);
  const settled = (row: BillingMonthRow) =>
    row.state === "closed" && !waiting.has(row.month) && !row.recentRuns[0]?.unclaimed_students?.length;
  return { shown: rows.filter((row) => !settled(row)), past: rows.filter(settled) };
}
