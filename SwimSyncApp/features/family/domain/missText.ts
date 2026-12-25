import { toSgDate } from "@/lib/lessonDates";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { formatTime, plural, shortDay } from "./format";

export type Miss = { cost: "free" | "package" | "adhoc"; deadline: string | null; told: boolean | null };

const pays = (m: Miss) => (m.cost === "package" ? "It uses 1 package lesson" : "You pay for the lesson");

export function momentText(iso: string): string {
  const minutes = nowMinutesInSg(new Date(iso));
  return `${shortDay(toSgDate(iso))}, ${formatTime(`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`)}`;
}

export const isLate = (m: Miss, now: number) => m.cost !== "free" && m.told === null && m.deadline !== null && now > Date.parse(m.deadline);

export function missText(m: Miss, now: number): string {
  if (m.cost === "free") return "Free to miss";
  if (m.told === true) return "The school was told in time, so it's free";
  if (m.told === false) return `The school was told too late. ${pays(m)}`;
  return isLate(m, now) ? `Too late to miss for free. ${pays(m)}` : `Free if you tell the school by ${momentText(m.deadline!)}`;
}

export const missPriceText = (hours: number) => `Free if you tell the school ${plural(hours, "hour")} before`;

export const missRuleText = (hours: number) => `Tell the school at least ${plural(hours, "hour")} before a lesson, or you pay for it.`;

export const takeBackText = (child: string) => `If ${child} then misses it, you pay for it.`;
