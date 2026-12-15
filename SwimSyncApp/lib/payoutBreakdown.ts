
import { formatSgd } from "./money";

export type PayoutItem = {
  payoutId: string;
  classTitle: string;
  sessionDate: string;
  amount: number;
  isAdjustment: boolean;
  originalPeriod: string | null;
};

export type Adjustment = { period: string | null; amount: number };

export type PayoutBreakdown = {
  lessons: number;
  lessonTotal: number;
  adjustments: Adjustment[];
};

const EMPTY: PayoutBreakdown = { lessons: 0, lessonTotal: 0, adjustments: [] };

export type PayoutItemIn = {
  payout_id?: unknown;
  amount?: unknown;
  class_title?: unknown;
  session_date?: unknown;
  is_adjustment?: unknown;
  original_period?: unknown;
};

export function parsePayoutItems(rows: readonly PayoutItemIn[] | null): PayoutItem[] {
  const out: PayoutItem[] = [];
  for (const row of rows ?? []) {
    if (typeof row?.payout_id !== "string") continue;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount)) continue;
    out.push({
      payoutId: row.payout_id,
      classTitle: typeof row.class_title === "string" ? row.class_title : "",
      sessionDate: typeof row.session_date === "string" ? row.session_date : "",
      amount,
      isAdjustment: row.is_adjustment === true,
      originalPeriod:
        typeof row.original_period === "string" ? row.original_period : null,
    });
  }
  return out;
}

export function breakdownByPayout(
  items: readonly PayoutItem[]
): Map<string, PayoutBreakdown> {
  const byPayout = new Map<string, PayoutBreakdown>();
  const adjustmentsByPayout = new Map<string, Map<string | null, number>>();

  for (const item of items) {
    const b =
      byPayout.get(item.payoutId) ??
      ({ lessons: 0, lessonTotal: 0, adjustments: [] } as PayoutBreakdown);
    if (item.isAdjustment) {
      const perPeriod =
        adjustmentsByPayout.get(item.payoutId) ?? new Map<string | null, number>();
      perPeriod.set(
        item.originalPeriod,
        (perPeriod.get(item.originalPeriod) ?? 0) + item.amount
      );
      adjustmentsByPayout.set(item.payoutId, perPeriod);
    } else {
      b.lessons += 1;
      b.lessonTotal = round2(b.lessonTotal + item.amount);
    }
    byPayout.set(item.payoutId, b);
  }

  for (const [payoutId, perPeriod] of adjustmentsByPayout) {
    const b = byPayout.get(payoutId) ?? { lessons: 0, lessonTotal: 0, adjustments: [] };
    b.adjustments = [...perPeriod.entries()]
      .map(([period, amount]) => ({ period, amount: round2(amount) }))
      .filter((a) => a.amount !== 0)
      .sort((x, y) => (x.period ?? "").localeCompare(y.period ?? ""));
    byPayout.set(payoutId, b);
  }

  return byPayout;
}

export function breakdownFor(
  map: Map<string, PayoutBreakdown>,
  payoutId: string
): PayoutBreakdown {
  return map.get(payoutId) ?? EMPTY;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatPeriod(period: string | null): string {
  if (!period || !/^\d{4}-\d{2}$/.test(period)) return "an earlier month";
  const [year, month] = period.split("-");
  const date = new Date(Number(year), Number(month) - 1, 1);
  return date.toLocaleDateString("en-SG", { month: "long", year: "numeric" });
}

export const formatMoney = (amount: number): string => formatSgd(amount);

export function describeAdjustment(a: Adjustment): string {
  const verb = a.amount < 0 ? "taken off for" : "added for";
  return `${formatMoney(a.amount)} ${verb} ${formatPeriod(a.period)}`;
}

export function describeLessons(count: number): string {
  return count === 1 ? "1 lesson" : `${count} lessons`;
}
