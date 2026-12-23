import { formatSgDate } from "@/lib/lessonDates";
import type { MoneyState, ToCome } from "../types";

type Row = { billing_month: string; collected: number; billed: number };

export function lastMonthMoney({ data, error }: { data: Row[] | null; error: unknown }, today: string, toCome: ToCome | null = null): MoneyState {
  if (error || !data) return { status: "failed" };
  if (data.length === 0) return { status: "none" };
  const { billing_month: ym, collected, billed } = data[0];
  if (!/^\d{4}-\d{2}$/.test(ym) || !Number.isFinite(collected) || !Number.isFinite(billed)) return { status: "failed" };
  const thisYear = ym.slice(0, 4) === today.slice(0, 4);
  const owed = Math.round(billed * 100) - Math.round(collected * 100);
  const agrees = toCome !== null && Math.round(toCome.amount * 100) === owed;
  return {
    status: "ready",
    month: formatSgDate(`${ym}-01`, thisYear ? { month: "long" } : { month: "long", year: "numeric" }),
    collected,
    billed,
    toCome: agrees ? toCome : null,
  };
}

type Unpaid = { data: { parent_id: string; net_amount: number }[] | null; count: number | null; error: unknown };

export function stillToCome({ data, count, error }: Unpaid): ToCome | null {
  if (error || !data || data.length === 0 || count !== data.length) return null;
  const cents = data.reduce((sum, i) => sum + Math.round(i.net_amount * 100), 0);
  if (!(cents > 0)) return null;
  return { amount: cents / 100, families: new Set(data.filter((i) => i.net_amount > 0).map((i) => i.parent_id)).size };
}
