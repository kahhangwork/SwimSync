import {
  addDays,
  rangeForView,
  type CalendarLesson,
  type CalendarView,
  type DateRange,
} from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { longDay } from "@/lib/longDay";


export function visibleLessons(
  allLessons: CalendarLesson[],
  location: string,
  coach: string
): CalendarLesson[] {
  return allLessons.filter(
    (l) => (!location || l.location === location) && (!coach || l.mainCoach.id === coach)
  );
}

export function expandDays(range: DateRange): string[] {
  const out: string[] = [];
  for (let d = range.from; d && d <= range.to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function calendarSummary(loading: boolean, visible: number, total: number): string {
  if (loading) return "Loading…";
  return `${visible} lesson${visible === 1 ? "" : "s"}${visible !== total ? ` of ${total}` : ""}`;
}

export function rangeLabel(view: CalendarView, anchor: string): string {
  const { from, to } = rangeForView(view, anchor);
  switch (view) {
    case "day":
      return longDay(anchor);
    case "month":
      return formatSgDate(anchor, { month: "long", year: "numeric" });
    case "week":
    case "agenda": {
      const sameMonth = from.slice(0, 7) === to.slice(0, 7);
      const start = sameMonth ? String(Number(from.slice(8, 10))) : formatSgDate(from, { day: "numeric", month: "short" });
      return `${start} to ${formatSgDate(to, { day: "numeric", month: "short", year: "numeric" })}`;
    }
  }
}
