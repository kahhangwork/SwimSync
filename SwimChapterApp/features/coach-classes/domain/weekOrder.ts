
import type { DayOfWeek } from "@/lib/lessonDates";

export const WEEK_ORDER: DayOfWeek[] = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

export type WeekdayGroup<T> = {
  day: string;
  isToday: boolean;
  items: T[];
};

export function groupByWeekday<T>(
  items: T[],
  dayOf: (item: T) => string,
  todayDow: DayOfWeek | null
): WeekdayGroup<T>[] {
  const buckets = new Map<string, T[]>();
  for (const item of items) {
    const day = dayOf(item);
    const list = buckets.get(day);
    if (list) list.push(item);
    else buckets.set(day, [item]);
  }

  const start = todayDow ? WEEK_ORDER.indexOf(todayDow) : -1;
  const known =
    start < 0
      ? WEEK_ORDER
      : [...WEEK_ORDER.slice(start), ...WEEK_ORDER.slice(0, start)];

  const groups: WeekdayGroup<T>[] = [];
  for (const day of known) {
    const list = buckets.get(day);
    if (list && list.length > 0) {
      groups.push({ day, isToday: day === todayDow, items: list });
    }
  }

  for (const [day, list] of buckets) {
    if (!(WEEK_ORDER as string[]).includes(day) && list.length > 0) {
      groups.push({ day, isToday: false, items: list });
    }
  }

  return groups;
}

export function weekdayLabel(day: string): string {
  return day.charAt(0).toUpperCase() + day.slice(1);
}
