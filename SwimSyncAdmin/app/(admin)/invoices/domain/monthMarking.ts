import type { CalendarLesson } from "@/lib/calendarLessons";
import { monthBounds } from "@/lib/lessonDates";
import { needsMarking } from "../../lessons/constants";

export type MarkingCount = { marked: number; total: number };

export function markingRange(month: string, windowStart: string, today: string): { from: string; to: string } | null {
  const { start, end } = monthBounds(month);
  const from = windowStart > start ? windowStart : start;
  const to = today < end ? today : end;
  return start && from <= to ? { from, to } : null;
}

export function countMarking(lessons: Pick<CalendarLesson, "progress">[]): MarkingCount {
  const marked = lessons.filter((l) => l.progress === "complete" || l.progress === "holiday").length;
  return { marked, total: marked + lessons.filter((l) => needsMarking(l.progress)).length };
}
