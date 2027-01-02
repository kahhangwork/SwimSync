import { formatSgStamp } from "@/lib/lessonDates";
import { addDays } from "@/lib/scheduleWeek";

export function formatTime(time: string): string {
  const [h, m] = time.split(":");
  const hour = parseInt(h, 10);
  return `${hour % 12 || 12}:${m} ${hour >= 12 ? "PM" : "AM"}`;
}

export const timeRange = (l: { start: string; end: string }) => `${formatTime(l.start)} to ${formatTime(l.end)}`;

export const shortDay = (date: string) =>
  formatSgStamp(date, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

type Named = { key: string; date: string; start: string; childId: string; cls: { title: string } };

export function dayOf(l: Named, all: readonly Named[]): string {
  const others = all.filter((o) => o.key !== l.key && o.childId === l.childId && o.date === l.date);
  if (others.length === 0) return shortDay(l.date);
  const when = `${shortDay(l.date)}, ${formatTime(l.start)}`;
  return others.some((o) => o.start === l.start) ? `${when}, ${l.cls.title}` : when;
}

export const weekday = (date: string) => formatSgStamp(date, { weekday: "long" });

export const dayMonth = (date: string) => formatSgStamp(date, { day: "numeric", month: "short" });

export const fullDate = (date: string) => formatSgStamp(date, { day: "numeric", month: "short", year: "numeric" });

export function dayParts(date: string): { weekday: string; day: string; month: string } {
  const [weekday, day, month] = shortDay(date).split(" ");
  return { weekday, day, month };
}

export function monthName(ym: string, today: string, always = false): string {
  const name = formatSgStamp(`${ym.slice(0, 7)}-01`, { month: "long" });
  return always || ym.slice(0, 4) !== today.slice(0, 4) ? `${name} ${ym.slice(0, 4)}` : name;
}

export function daysUntil(date: string, today: string): string {
  if (date === today) return "today";
  if (date === addDays(today, 1)) return "tomorrow";
  let days = 0;
  for (let d = today; d < date; d = addDays(d, 1)) days++;
  return `in ${days} days`;
}

export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
export const lessonCount = (n: number) => plural(n, "lesson");

export function listOf(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const LINK_WORD = /^(bin|binte|binti|bte|s\/o|d\/o|a\/l|a\/p)$/i;
const words = (name: string) => name.trim().split(/\s+/);

export function callName(fullName: string, family: readonly string[]): string {
  const own = words(fullName);
  const shared = (word: string) => family.some((n) => words(n).length > 1 && words(n).some((w) => w.toLowerCase() === word.toLowerCase()));
  const link = own.findIndex((w) => LINK_WORD.test(w));
  if (link > 0) return own.slice(0, link).join(" ");
  if (own.length < 2 || link === 0) return own.join(" ");
  if (shared(own[own.length - 1])) return own.slice(0, -1).join(" ");
  return shared(own[0]) ? own.slice(1).join(" ") : own.join(" ");
}

export function shortNames(children: readonly { id: string; full_name: string }[], parentName: string): Map<string, string> {
  const short = children.map((c) =>
    callName(c.full_name, [parentName, ...children.filter((o) => o.id !== c.id).map((o) => o.full_name)])
  );
  const same = short.map((n) => short.filter((o) => o.toLowerCase() === n.toLowerCase()).length > 1);
  return new Map(children.map((c, i) => [c.id, same[i] ? c.full_name.trim() : short[i]]));
}

export function coachTitle(fullName: string | null | undefined): string {
  const name = (fullName ?? "").trim();
  if (!name) return "Your coach";
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}

export function dayWord(day: string): string {
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}s`;
}

export function phoneLabel(phone: string): string {
  const local = phone.replace(/^\+65/, "");
  return local === phone ? phone : `${local.slice(0, 4)} ${local.slice(4)}`;
}

const MARKS: Record<string, { label: string; tone: "success" | "neutral" }> = {
  present: { label: "Present", tone: "success" },
  absent: { label: "Absent", tone: "neutral" },
  cancelled_rain: { label: "Rained out", tone: "neutral" },
  cancelled_coach: { label: "Cancelled", tone: "neutral" },
  trial_free: { label: "Free trial", tone: "success" },
  trial_paid: { label: "Paid trial", tone: "success" },
  holiday: { label: "Public holiday", tone: "neutral" },
};

export const markOf = (status: string) => MARKS[status] ?? { label: status.replace(/_/g, " "), tone: "neutral" as const };

export const isCharged = (status: string) => status === "present" || status === "trial_paid";

export const isBilledLine = (status: string) => isCharged(status) || status === "absent";
