import { describe, expect, it } from "vitest";
import type { CalendarLesson } from "@/lib/calendarLessons";
import { heldUpMonths, lessonView } from "./lessonRows";


const lesson = (over: Partial<CalendarLesson>): CalendarLesson => ({
  key: over.key ?? `${over.classId ?? "c"}|${over.date ?? "2026-09-14"}`,
  classId: "c",
  date: "2026-09-14",
  sessionId: null,
  start: "17:00",
  end: "18:00",
  startMin: 1020,
  endMin: 1080,
  title: "Dolphins",
  location: "Pool A",
  colourKey: null,
  capacity: null,
  enrolled: 3,
  guests: 0,
  mainCoach: { id: "coach-1", name: "Ana", isCover: false },
  subName: null,
  shadowNames: [],
  progress: "complete",
  marked: 3,
  offPattern: false,
  holidayName: null,
  cancellationReason: null,
  students: [],
  ...over,
});

describe("lessonView", () => {
  const all: CalendarLesson[] = [
    lesson({ key: "a", date: "2026-09-14", location: "Pool A", mainCoach: { id: "c1", name: "Ana", isCover: false }, progress: "complete" }),
    lesson({ key: "b", date: "2026-09-14", location: "Pool B", mainCoach: { id: "c2", name: "Bo", isCover: false }, progress: "unmarked" }),
    lesson({ key: "c", date: "2026-09-16", location: "Pool A", mainCoach: { id: "c1", name: "Ana", isCover: false }, progress: "partial" }),
  ];
  const keys = (over: Partial<Parameters<typeof lessonView>[0]>) =>
    lessonView({ all, mode: "week", location: "", coach: "", ...over }).map((l) => l.key);

  it("the whole week keeps everything", () => expect(keys({})).toEqual(["a", "b", "c"]));
  it("Need marking keeps only unmarked and partly marked lessons", () => expect(keys({ mode: "needs" })).toEqual(["b", "c"]));
  it("location and coach narrow the list", () => expect(keys({ location: "Pool A", coach: "c1" })).toEqual(["a", "c"]));
});

it.each([
  [[], ""],
  [["2026-12-19", "2026-12-20"], "December"],
  [["2026-12-05", "2026-11-29"], "November and December"],
  [["2026-12-05", "2026-11-29", "2026-10-04"], "October, November and December"],
])("names the months that unmarked lessons on %j hold up", (dates, words) => {
  const marked = lesson({ date: "2026-08-03", progress: "complete" });
  expect(heldUpMonths([marked, ...dates.map((date) => lesson({ date, progress: "unmarked" }))], "2026-12-23")).toBe(words);
});

it("names the year of a lesson from an earlier year", () => {
  const old = ["2025-12-29", "2026-01-05"].map((date) => lesson({ date, progress: "unmarked" }));
  expect(heldUpMonths(old, "2026-01-10")).toBe("December 2025 and January");
});
