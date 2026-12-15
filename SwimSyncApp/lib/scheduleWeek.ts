
import { expectedLessonDates, type DayOfWeek } from "./lessonDates";

const DAY_MS = 86_400_000;

const MONDAY_FIRST: DayOfWeek[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

function pad(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function parseDate(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return NaN;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function formatDate(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(date: string, n: number): string {
  const ms = parseDate(date);
  if (Number.isNaN(ms)) return date;
  return formatDate(ms + n * DAY_MS);
}

export function startOfWeek(date: string): string {
  const ms = parseDate(date);
  if (Number.isNaN(ms)) return date;
  const dow = new Date(ms).getUTCDay();
  const backToMonday = (dow + 6) % 7;
  return formatDate(ms - backToMonday * DAY_MS);
}

export function weekBounds(monday: string): { start: string; end: string } {
  return { start: monday, end: addDays(monday, 6) };
}

export function mondayForOffset(today: string, weekOffset: number): string {
  return addDays(startOfWeek(today), weekOffset * 7);
}

export function selectableWeekOffsets(
  today: string,
  floor: string | null | undefined
): { min: number; max: number } {
  const max = 1;
  if (!floor) return { min: 0, max };
  const thisMonday = startOfWeek(today);
  const floorMonday = startOfWeek(floor);
  const a = parseDate(thisMonday);
  const b = parseDate(floorMonday);
  if (Number.isNaN(a) || Number.isNaN(b)) return { min: 0, max };
  const min = Math.min(0, Math.round((b - a) / (7 * DAY_MS)));
  return { min, max };
}

export function canGoBack(weekOffset: number, min: number): boolean {
  return weekOffset > min;
}

export function canGoForward(weekOffset: number, max: number): boolean {
  return weekOffset < max;
}

export function weekLabel(monday: string, today: string): string {
  const offset = Math.round(
    (parseDate(monday) - parseDate(startOfWeek(today))) / (7 * DAY_MS)
  );
  if (offset === 0) return "This week";
  if (offset === -1) return "Last week";
  if (offset === 1) return "Next week";
  return "";
}

export function mondayFirstIndex(date: string): number {
  const ms = parseDate(date);
  if (Number.isNaN(ms)) return -1;
  return (new Date(ms).getUTCDay() + 6) % 7;
}

export function weekdayOf(date: string): DayOfWeek | null {
  const i = mondayFirstIndex(date);
  return i < 0 ? null : MONDAY_FIRST[i];
}

export function lessonDatesInRange(
  dayOfWeek: DayOfWeek,
  from: string,
  to: string,
  bookedDates: Iterable<string> = [],
  sessionDates: Iterable<string> = []
): string[] {
  const inRange = (d: string) => d >= from && d <= to;
  return [
    ...new Set([
      ...expectedLessonDates(dayOfWeek, from, to),
      ...[...bookedDates].filter(inRange),
      ...[...sessionDates].filter(inRange),
    ]),
  ].sort();
}
