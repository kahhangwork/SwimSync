import { formatSgStamp } from "@/lib/lessonDates";
import type { CoachRates, Rate } from "../types";
import type { CoachRateRow } from "../dao/coaches.repo";

export function rateFromLabel(effectiveFrom: string | null | undefined): string {
  if (!effectiveFrom) return "—";
  if (effectiveFrom <= "2000-01-01") return "From the start";
  return formatSgStamp(effectiveFrom, { day: "numeric", month: "short", year: "numeric" });
}

export const rateTerms = (r: Rate) => `S$${r.amount.toFixed(2)} per ${r.unit_minutes} min`;

function latest(rows: Omit<CoachRateRow, "id" | "coach_id">[]): Rate | null {
  const [row] = rows.slice().sort((a, b) => b.effective_from.localeCompare(a.effective_from));
  return row
    ? { amount: Number(row.amount), unit_minutes: row.unit_minutes, effective_from: row.effective_from }
    : null;
}

export function toCoachRates(rows: Omit<CoachRateRow, "id" | "coach_id">[]): CoachRates {
  return {
    rate: latest(rows.filter((r) => (r.role ?? "main") === "main")),
    shadowRate: latest(rows.filter((r) => r.role === "shadow")),
  };
}

export function ratesByCoach(coachIds: string[], rows: CoachRateRow[]): Map<string, CoachRates> {
  return new Map(coachIds.map((id) => [id, toCoachRates(rows.filter((r) => r.coach_id === id))]));
}
