import type { LessonProgress } from "@/lib/attendanceSummary";
import type { LessonChild, WeekLesson } from "../types";
import { laterThan, needsMarks, nextDayWord, pastNotice, roleLine, savedTally, stateOf, tagOf, todayLine, todayView, whenOf } from "./todayView";

const TODAY = "2026-12-23";
const NOW = 16 * 60 + 40;
const kids = (n: number, status: LessonChild["status"] = null): LessonChild[] =>
  Array.from({ length: n }, (_, i) => ({ id: `k${i}`, name: `Kid${i} Tan`, guest: null, status }));

function lesson(over: Partial<WeekLesson> = {}): WeekLesson {
  const children = over.children ?? kids(2);
  return {
    classId: "c1", date: TODAY, startTime: "16:30:00", endTime: "17:15:00", title: "Stroke School",
    location: "Pool", locationId: null, address: null, colour: null, sessionId: null,
    progress: { kind: "unmarked" } as LessonProgress, summary: "", students: children.length, guests: 0,
    children, told: [], role: "owner", classCoach: null, cancelled: false, cancelReason: null, ...over,
  };
}
const complete: LessonProgress = { kind: "complete", total: 2 };
const at = (startTime: string, endTime: string) => ({ startTime, endTime });
const backlog = (l: WeekLesson) => ({
  class_id: l.classId, class_title: l.title, date: l.date, session_id: null, progress: l.progress, summary: "", lesson: l,
});

describe("a lesson's tag", () => {
  it.each([
    [{}, "Now", "info"],
    [at("15:00:00", "15:45:00"), "Not marked", "warning"],
    [{ date: "2026-12-21" }, "Not marked", "danger"],
    [{ date: "2026-12-21", progress: { kind: "partial", marked: 1, total: 2 } }, "1 of 2 marked", "danger"],
    [at("18:00:00", "18:45:00"), "Later", "neutral"],
    [{ progress: complete }, "Marked", "success"],
    [{ cancelled: true }, "Cancelled", "warning"],
    [{ role: "covered" }, "Covered", "neutral"],
    [{ role: "shadow" }, "Shadowing", "neutral"],
    [{ role: "cover" }, "Now", "info"],
    [{ children: [] }, "No children", "neutral"],
  ] as [Partial<WeekLesson>, string, string][])("%j → %s", (over, label, tone) => {
    expect(tagOf(lesson(over), TODAY, NOW)).toEqual({ label, tone });
  });

  it("a lesson on another day ahead has no tag", () => {
    expect(tagOf(lesson({ date: "2026-12-24" }), TODAY, NOW)).toBeNull();
  });

  it("the last minute is still now", () => {
    expect(stateOf(lesson(), TODAY, 17 * 60 + 15)).toBe("now");
    expect(stateOf(lesson(), TODAY, 17 * 60 + 16)).toBe("late");
  });
});

describe("today's lists", () => {
  const view = (lessons: WeekLesson[], past: WeekLesson[] = []) =>
    todayView({ lessons, backlog: past.map(backlog), today: TODAY, nowMins: NOW });

  it("a lesson someone else marks, a cancelled one and an empty one never count as left to mark", () => {
    const v = view([
      lesson({ classId: "a" }),
      lesson({ classId: "b", role: "shadow" }),
      lesson({ classId: "c", role: "covered" }),
      lesson({ classId: "d", cancelled: true }),
      lesson({ classId: "e", children: [] }),
    ]);
    expect(v.toMark.map((l) => l.classId)).toEqual(["a"]);
    expect(v.others.map((l) => l.classId)).toEqual(["b", "c", "d", "e"]);
    expect(todayLine(v)).toBe("4 lessons, 6 children. 1 left to mark");
  });

  it("only a lesson the coach marks themselves, that is on and has children, can be opened for marking", () => {
    expect([lesson({}), lesson({ role: "cover" })].map(needsMarks)).toEqual([true, true]);
    expect(
      [lesson({ cancelled: true }), lesson({ role: "shadow" }), lesson({ role: "covered" }), lesson({ children: [] })].map(needsMarks)
    ).toEqual([false, false, false, false]);
  });

  it("with past lessons waiting, the one on now goes above them and is not repeated", () => {
    const v = view([lesson({ classId: "now" }), lesson({ classId: "later", ...at("18:00:00", "18:45:00") })], [
      lesson({ classId: "late2", date: "2026-12-21", ...at("17:45:00", "18:30:00") }),
      lesson({ classId: "late1", date: "2026-12-21", ...at("17:00:00", "17:45:00") }),
    ]);
    expect(v.now.map((l) => l.classId)).toEqual(["now"]);
    expect(v.past.map((l) => l.classId)).toEqual(["late1", "late2"]);
    expect(v.rest.map((l) => l.classId)).toEqual(["later"]);
  });

  it("the next lesson skips one the school cancelled and one another coach takes", () => {
    const v = view([
      lesson({ classId: "x", date: "2026-12-24", cancelled: true }),
      lesson({ classId: "y", date: "2026-12-24", role: "covered" }),
      lesson({ classId: "z", date: "2026-12-26" }),
    ]);
    expect(v.next?.classId).toBe("z");
    expect(todayLine(v)).toBe("No lessons today");
  });
});

describe("words", () => {
  it("the past notice names the day when there is one, and every month held up", () => {
    expect(pastNotice([])).toBeNull();
    expect(pastNotice([lesson({ date: "2026-12-21" })])).toEqual({
      title: "1 lesson from Monday not marked", detail: "December can't be billed until it is marked.",
    });
    expect(pastNotice([lesson({ date: "2026-11-30" }), lesson({ date: "2026-12-21" })])).toEqual({
      title: "2 lessons not marked", detail: "November and December can't be billed until they are marked.",
    });
  });

  it("a cover says whose lesson it is; the others can't be named", () => {
    expect(roleLine(lesson({ role: "cover", classCoach: "Wei" }))).toBe("Covering for Coach Wei");
    expect(roleLine(lesson({ role: "cover" }))).toBe("Covering this lesson");
    expect(roleLine(lesson({ role: "covered", classCoach: "Daniel Lim" }))).toBe("Another coach takes this one");
    expect(roleLine(lesson({ classCoach: "Daniel Lim" }))).toBeNull();
  });

  it("dates and times", () => {
    expect(whenOf(lesson(), TODAY)).toBe("4:30 PM");
    expect(whenOf(lesson({ date: "2026-12-21" }), TODAY)).toBe("Mon 21 Dec, 4:30 PM");
    expect([nextDayWord("2026-12-24", TODAY), nextDayWord("2026-12-26", TODAY)]).toEqual(["tomorrow", "Sat 26 Dec"]);
  });

  it("a done lesson's count, and a lesson that was all public holiday", () => {
    expect(savedTally(lesson({ children: [...kids(2, "present"), ...kids(1, "trial_paid")] }))).toBe("2 present, 1 paid trial");
    expect(savedTally(lesson({ children: kids(2, "cancelled_coach") }))).toBe("Cancelled");
    expect(savedTally(lesson({ children: kids(2, "holiday") }))).toBe("Public holiday, no charge");
  });
});

describe("which lessons 'later' means", () => {
  const first = lesson({ classId: "first" });
  const later = lesson({ classId: "later", ...at("18:00:00", "18:45:00") });
  const ids = (from: WeekLesson, all: WeekLesson[], started = new Set<string>()) =>
    laterThan(from, all, TODAY, started).map((l) => l.classId);

  it("only today's, only after this one, only untouched ones", () => {
    const partial = lesson({ classId: "partial", ...at("18:45:00", "19:30:00"), progress: { kind: "partial", marked: 1, total: 2 } });
    const early = lesson({ classId: "early", ...at("15:00:00", "15:45:00") });
    const tomorrow = lesson({ classId: "tomorrow", date: "2026-12-24", ...at("18:00:00", "18:45:00") });
    expect(ids(first, [first, later, partial, early, tomorrow])).toEqual(["later"]);
    expect(ids(first, [first, later], new Set([`later:${TODAY}`]))).toEqual([]);
  });

  it("none from a past lesson or one that is already marked", () => {
    expect(ids(lesson({ date: "2026-12-21" }), [later])).toEqual([]);
    expect(ids(lesson({ progress: complete }), [later])).toEqual([]);
  });
});
