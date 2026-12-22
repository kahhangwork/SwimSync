import { formatSgDate } from "@/lib/lessonDates";
import type { MoneyState } from "../types";

type Row = { billing_month: string; collected: number; billed: number };

export function lastMonthMoney({ data, error }: { data: Row[] | null; error: unknown }, today: string): MoneyState {
  if (error || !data) return { status: "failed" };
  if (data.length === 0) return { status: "none" };
  const { billing_month: ym, collected, billed } = data[0];
  if (!/^\d{4}-\d{2}$/.test(ym) || !Number.isFinite(collected) || !Number.isFinite(billed)) return { status: "failed" };
  const thisYear = ym.slice(0, 4) === today.slice(0, 4);
  return {
    status: "ready",
    month: formatSgDate(`${ym}-01`, thisYear ? { month: "long" } : { month: "long", year: "numeric" }),
    collected,
    billed,
  };
}
