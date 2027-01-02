import { monthLabel, type BillingMonthRow, type RunBlockingLesson } from "@/lib/billingMonths";

export function generateBlockedReason(
  rows: BillingMonthRow[],
  genMonth: string
): { monthLabel: string; blocking: RunBlockingLesson[] } | null {
  const row = rows.find((r) => r.month === genMonth);
  if (!row || row.state !== "open") return null;
  const blocking = row.recentRuns[0]?.blocking ?? [];
  if (blocking.length === 0) return null;
  return { monthLabel: monthLabel(row.month), blocking };
}
