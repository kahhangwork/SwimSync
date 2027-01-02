import type { CalendarLesson } from "@/lib/calendarLessons";
import { formatSgDate } from "@/lib/lessonDates";
import { needsMarking } from "../constants";

export function lessonView(opts: {
  all: CalendarLesson[];
  mode: "week" | "needs";
  location: string;
  coach: string;
}): CalendarLesson[] {
  const { all, mode, location, coach } = opts;
  return all.filter(
    (l) =>
      (!location || l.location === location) &&
      (!coach || l.mainCoach.id === coach) &&
      (mode !== "needs" || needsMarking(l.progress))
  );
}

export function heldUpMonths(lessons: CalendarLesson[], today: string): string {
  const firsts = [...new Set(lessons.filter((l) => needsMarking(l.progress)).map((l) => `${l.date.slice(0, 7)}-01`))].sort();
  const names = firsts.map((d) => formatSgDate(d, { month: "long", year: d.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric" }));
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
