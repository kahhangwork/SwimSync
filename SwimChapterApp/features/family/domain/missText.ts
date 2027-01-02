import { toSgDate } from "@/lib/lessonDates";
import { formatSgd } from "@/lib/money";
import { nowMinutesInSg } from "@/lib/timeOfDay";
import { formatTime, plural, shortDay } from "./format";

export type Miss = { cost: "free" | "package" | "adhoc"; deadline: string | null; told: boolean | null; individual?: number | null };

const pays = (m: Miss) => (m.cost === "package" ? "It uses 1 package lesson" : "You pay for the lesson");

export function momentText(iso: string): string {
  const minutes = nowMinutesInSg(new Date(iso));
  return `${shortDay(toSgDate(iso))}, ${formatTime(`${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`)}`;
}

export const isLate = (m: Miss, now: number) => m.cost !== "free" && m.told === null && m.deadline !== null && now > Date.parse(m.deadline);

export function missText(m: Miss, now: number): string {
  if (m.cost === "free") return "Free to miss";
  if (m.told === true) return "The school was told in time, so it's free";
  if (m.individual !== undefined && m.deadline) {
    const price = m.cost === "package" ? "1 package lesson" : m.individual ? formatSgd(m.individual) : "individual price unavailable";
    const when = momentText(m.deadline);
    if (m.told === false || isLate(m, now)) return `Past the ${when} deadline. If missed, ${price}.`;
    return `Give notice in the app by ${when} to miss for free. Otherwise, ${price}.`;
  }
  if (m.told === false) return `The school was told too late. ${pays(m)}`;
  return isLate(m, now) ? `Too late to miss for free. ${pays(m)}` : `Free if you tell the school by ${momentText(m.deadline!)}`;
}

type Hours = number | "unread";

export const appNotice = (hours: Hours) => hours === "unread" ? "The cost could not be loaded." :
  `Give notice in the app at least ${plural(hours, "hour")} before the lesson. A message alone doesn’t count. Without timely notice, a missed lesson may use a package credit or cost the individual rate.`;

export const missPriceText = (hours: Hours) => hours === "unread" ? "Could not be loaded" : `Free if you tell the school ${plural(hours, "hour")} before`;

export const missRuleText = (hours: Hours) => hours === "unread" ? "The rule for missed lessons could not be loaded." : `Tell the school at least ${plural(hours, "hour")} before a lesson, or you pay for it.`;

export const takeBackText = (child: string, hours: Hours) => `If ${child} then misses it, you ${hours === "unread" ? "may have to pay" : "pay"} for it.`;
