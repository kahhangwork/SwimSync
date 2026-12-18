import { describe, expect, it } from "vitest";
import type { CalendarLesson, LessonProgress } from "@/lib/calendarLessons";
import { lessonsRunning, TODAY_SHOWN, todayLessons } from "./todayLessons";

const DAY = "2026-12-19";
const lesson = (hour: number, progress: LessonProgress, over: Partial<CalendarLesson> = {}) =>
  ({
    key: `c${hour}|${DAY}`, classId: `c${hour}`, date: DAY, start: `${hour}:00`, startMin: hour * 60, endMin: hour * 60 + 60,
    title: `Class ${hour}`, enrolled: 2, guests: 0, marked: 0, mainCoach: { id: "k", name: "Coach Marcus", isCover: false }, progress, ...over,
  }) as CalendarLesson;

describe("todayLessons", () => {
  it("says where each of today's lessons stands, with one Next", () => {
    const { shown, more } = todayLessons(
      [
        lesson(8, "complete"),
        lesson(9, "unmarked"),
        lesson(10, "upcoming"),
        lesson(12, "upcoming", { enrolled: 1 }),
        lesson(16, "upcoming"),
        lesson(9, "unmarked", { key: "other", date: "2026-12-20" }),
      ],
      DAY,
      10 * 60 + 30
    );
    expect(shown.map((l) => l.status)).toEqual(["Marked", "Needs marking", "Now", "Next", "Later"]);
    expect(shown[3]).toMatchObject({ detail: "12:00 PM · Coach Marcus · 1 child", href: `/lessons/c12/${DAY}` });
    expect(more).toBe(0);
  });

  it("calls a half-marked lesson late only once it has ended", () => {
    const half = [lesson(9, "partial", { marked: 1 })];
    expect(todayLessons(half, DAY, 9 * 60 + 30).shown[0]).toMatchObject({ status: "1 of 2 marked", tone: "info" });
    expect(todayLessons(half, DAY, 10 * 60).shown[0].tone).toBe("danger");
  });

  it("on a long day drops the marked lessons first, never the one that needs marking", () => {
    const day = [lesson(7, "unmarked"), lesson(8, "complete"), lesson(9, "complete"), ...[13, 14, 15, 16].map((h) => lesson(h, "upcoming"))];
    const { shown, more } = todayLessons(day, DAY, 12 * 60);
    expect(shown).toHaveLength(TODAY_SHOWN);
    expect(shown.map((l) => l.title)).toEqual(["Class 7", "Class 13", "Class 14", "Class 15", "Class 16"]);
    expect(more).toBe(2);
  });
});

it("counts the week's lessons without the cancelled and holiday ones", () => {
  expect(lessonsRunning([lesson(8, "complete"), lesson(9, "cancelled"), lesson(10, "holiday"), lesson(11, "no-students")])).toBe(2);
});
