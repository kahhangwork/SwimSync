import { formatSgDate } from "@/lib/lessonDates";

export function formatTime(time: string): string {
  const [h, m] = time.split(":");
  const hour = parseInt(h, 10);
  const ampm = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${m} ${ampm}`;
}

export const shortDate = (d: string) =>
  formatSgDate(d, { day: "numeric", month: "short" });
export const dayHeading = (d: string) =>
  formatSgDate(d, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sept", "Oct", "Nov", "Dec"];

export function blockedMonths(dates: string[]): string {
  const months = [...new Set(dates.map((d) => d.slice(0, 7)))].sort();
  const names = months.map((ym) => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym);
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function coachTitle(fullName: string | null | undefined): string {
  const name = (fullName ?? "").trim();
  if (!name) return "Coach —";
  return /^coach\b/i.test(name) ? name : `Coach ${name}`;
}
