import type { OverviewRow } from "../types";

const cents = (amount: number) => Math.round(amount * 100);

export function familiesBehind(rows: OverviewRow[], key: "owed" | "overdue", total: number): number | null {
  const counted = rows.filter((row) => row[key] > 0);
  return counted.reduce((sum, row) => sum + cents(row[key]), 0) === cents(total) ? counted.length : null;
}
