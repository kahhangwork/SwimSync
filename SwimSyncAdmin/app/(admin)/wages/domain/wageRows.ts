import { money as plainMoney } from "@/lib/money";
import { todayInSg } from "@/lib/lessonDates";
import type { LessonLine, PayoutItem } from "./payoutItems";
import type { CoachRow } from "../types";
import type { CoachSelectRow, PayoutSelectRow } from "../dao/wages.repo";

export function currentMonth(): string {
  return todayInSg().slice(0, 7);
}

export function money(amount: number): string {
  return `${amount < 0 ? "−" : ""}${plainMoney(Math.abs(amount))}`;
}

export function lineDetail(line: LessonLine): string {
  const parts: string[] = [];

  if (line.items.length > 1) {
    parts.push(`${line.items.length} entries`);
  } else if (line.items[0].basis === "flat") {
    parts.push("class flat rate");
  } else if (line.items[0].minutes != null) {
    parts.push(`${line.items[0].minutes} min`);
  }

  if (line.adjustedPeriods.length > 0) {
    parts.push(`correcting ${line.adjustedPeriods.join(", ")}`);
  }

  return parts.join(" · ");
}

export function toCoachRow(c: CoachSelectRow): CoachRow {
  const prof = Array.isArray(c.profiles) ? c.profiles[0] : c.profiles;
  return { id: c.id, name: prof?.full_name ?? "—" };
}

export function toPayoutItems(p: PayoutSelectRow): PayoutItem[] {
  return (p.coach_payout_items ?? []).map((i) => ({
    id: i.id,
    lesson_session_id: i.lesson_session_id,
    class_title: i.class_title,
    session_date: i.session_date,
    basis: i.basis,
    minutes: i.minutes,
    amount: Number(i.amount),
    is_adjustment: i.is_adjustment,
    original_period: i.original_period,
  }));
}

export function unknownWriteOutcome(status: number) {
  return status === 0 || status === 408 || status >= 500;
}
