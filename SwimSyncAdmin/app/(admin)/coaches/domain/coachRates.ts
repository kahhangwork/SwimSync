import { formatSgStamp } from "@/lib/lessonDates";
import type { CoachRates, Rate } from "../types";
import type { CoachRateRow } from "../dao/coaches.repo";

export function rateFromLabel(effectiveFrom: string | null | undefined): string {
  if (!effectiveFrom) return "—";
  if (effectiveFrom <= "2000-01-01") return "From the start";
  return formatSgStamp(effectiveFrom, { day: "numeric", month: "short", year: "numeric" });
}

export const rateTerms = (r: Rate) => `S$${r.amount.toFixed(2)} per ${r.unit_minutes} min`;

type RateRow = Omit<CoachRateRow, "id" | "coach_id">;

export function noRateLabel(rates: CoachRates): string {
  if (rates.nextRates.length) return "No teaching rate yet";
  return rates.shadowRate || rates.nextShadowRates.length ? "No teaching rate" : "Not on payroll";
}

function currentAndNext(rows: RateRow[], today: string): [Rate | null, Rate[]] {
  const dated = rows
    .map((r): Rate => ({ amount: Number(r.amount), unit_minutes: r.unit_minutes, effective_from: r.effective_from }))
    .sort((a, b) => a.effective_from.localeCompare(b.effective_from));
  return [
    dated.filter((r) => r.effective_from <= today).at(-1) ?? null,
    dated.filter((r) => r.effective_from > today),
  ];
}

export function toCoachRates(rows: RateRow[], today: string): CoachRates {
  const [rate, nextRates] = currentAndNext(rows.filter((r) => (r.role ?? "main") === "main"), today);
  const [shadowRate, nextShadowRates] = currentAndNext(rows.filter((r) => r.role === "shadow"), today);
  return { rate, nextRates, shadowRate, nextShadowRates };
}

export function ratesByCoach(coachIds: string[], rows: CoachRateRow[]): Map<string, CoachRateRow[]> {
  return new Map(coachIds.map((id) => [id, rows.filter((r) => r.coach_id === id)]));
}
