import { describe, expect, it } from "vitest";
import type { CalendarLesson, LessonProgress } from "@/lib/calendarLessons";
import { dayCount, todayBoard } from "./todayLessons";

const DAY = "2026-12-19";
const lesson = (hour: number, progress: LessonProgress, over: Partial<CalendarLesson> = {}) =>
  ({
    key: `c${hour}|${DAY}`, classId: `c${hour}`, date: DAY, start: `${hour}:00`, startMin: hour * 60, endMin: hour * 60 + 60,
    title: `Class ${hour}`, enrolled: 2, guests: 0, marked: 0, colourKey: "teal",
    mainCoach: { id: "k", name: "Coach Marcus", isCover: false }, progress, ...over,
  }) as CalendarLesson;
const mei = { id: "m", name: "Coach Mei", isCover: true };
const statuses = (lessons: CalendarLesson[], now: number) =>
  todayBoard(lessons, DAY, now).lanes.flatMap((lane) => lane.lessons.map((l) => l.status));

describe("todayBoard", () => {
  it("says where each of today's lessons stands", () => {
    const day = [
      lesson(8, "complete"), lesson(9, "unmarked"), lesson(10, "upcoming"), lesson(12, "upcoming", { enrolled: 1 }),
      lesson(16, "upcoming"), lesson(17, "holiday"), lesson(18, "cancelled"), lesson(19, "no-students", { enrolled: 0 }),
      lesson(9, "unmarked", { key: "other", date: "2026-12-20" }),
    ];
    expect(statuses(day, 10 * 60 + 30)).toEqual([
      "Marked", "Needs marking", "Now", "Next", "Later", "Holiday", "Cancelled", "No children",
    ]);
    expect(todayBoard(day, DAY, 10 * 60 + 30).lanes[0].lessons[3]).toMatchObject({
      time: "12:00 PM", children: "1 child", href: `/lessons/c12/${DAY}`, colour: "teal",
    });
  });

  it("calls every lesson at the next start time Next", () => {
    const day = [lesson(9, "upcoming"), lesson(9, "upcoming", { key: "m9", mainCoach: mei }), lesson(10, "upcoming")];
    expect(statuses(day, 8 * 60)).toEqual(["Next", "Later", "Next"]);
  });

  it("calls a half-marked lesson late only once it has ended", () => {
    const half = [lesson(9, "partial", { marked: 3, enrolled: 4, guests: 1 })];
    const at = (now: number) => todayBoard(half, DAY, now).lanes[0].lessons[0];
    expect(at(9 * 60 + 30)).toMatchObject({ status: "3 of 5 marked", tone: "info" });
    expect(at(10 * 60).tone).toBe("danger");
  });

  it("gives each coach a lane, and puts a covered lesson with whoever teaches it", () => {
    const { lanes } = todayBoard([lesson(9, "upcoming", { mainCoach: mei }), lesson(8, "upcoming"), lesson(10, "upcoming")], DAY, 0);
    expect(lanes.map((lane) => [lane.coach, lane.lessons.map((l) => l.title)])).toEqual([
      ["Coach Marcus", ["Class 8", "Class 10"]],
      ["Coach Mei", ["Class 9"]],
    ]);
  });

  it("stacks one coach's overlapping lessons, and keeps back-to-back ones on one row", () => {
    const overlap = todayBoard(
      [lesson(9, "upcoming"), lesson(9, "upcoming", { key: "b", startMin: 570, endMin: 630 }), lesson(11, "upcoming"), lesson(12, "upcoming")], DAY, 0
    ).lanes[0];
    expect(overlap.rows).toBe(2);
    expect(overlap.lessons.map((l) => l.row)).toEqual([0, 1, 0, 0]);
  });

  it("puts blocks on an axis of whole hours, wide enough for the shortest lesson", () => {
    const board = todayBoard([lesson(16, "upcoming", { startMin: 990, endMin: 1020 }), lesson(19, "upcoming")], DAY, 0);
    expect(board.hours).toEqual([
      { label: "4 PM", left: 0 }, { label: "5 PM", left: 25 }, { label: "6 PM", left: 50 }, { label: "7 PM", left: 75 },
    ]);
    expect(board.lanes[0].lessons.map((l) => [l.left, l.width])).toEqual([[12.5, 12.5], [75, 25]]);
    expect(board.minWidth * 0.125).toBe(120);
  });

  it("keeps every lesson of a long day", () => {
    expect(statuses([7, 8, 9, 13, 14, 15, 16, 17].map((h) => lesson(h, "complete")), 0)).toHaveLength(8);
  });

  it("has no lanes on a day without lessons", () => {
    expect(todayBoard([lesson(9, "upcoming", { date: "2026-12-20" })], DAY, 0).lanes).toEqual([]);
  });
});

it("counts a child with two lessons in a day once", () => {
  const kid = (id: string) => ({ id, name: id, kind: "enrolled" as const, status: null, informedAt: null });
  const day = [lesson(9, "upcoming", { students: [kid("a"), kid("b")] }), lesson(11, "upcoming", { students: [kid("a")] })];
  expect(dayCount(day, DAY)).toEqual({ date: DAY, lessons: 2, swimmers: 2 });
});
