import { describe, it, expect } from "vitest";
import {
  assignableClassShadows,
  lessonDatesInMonth,
  buildLessonRosters,
  type SessionCoachRow,
  type LessonSessionRow,
} from "./sessionRoster";

const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const T = "tttttttt-tttt-tttt-tttt-tttttttttttt";

const NAMES = new Map([
  [A, "Coach A"],
  [B, "Coach B"],
  [T, "Trainee T"],
]);

const CLASS = { classCoachOn: () => ({ id: A, name: "Coach A" }) };

const JULY_TUESDAYS = ["2026-07-07", "2026-07-14", "2026-07-21", "2026-07-28"];

function build(
  sessions: LessonSessionRow[],
  rosterRows: SessionCoachRow[],
  dates: string[] = JULY_TUESDAYS
) {
  return buildLessonRosters({
    dates,
    dayOfWeek: "tuesday",
    sessions,
    rosterRows,
    coachNames: NAMES,
    ...CLASS,
  });
}

describe("lessonDatesInMonth", () => {
  it("lists the weekly pattern when nothing has been marked yet", () => {
    expect(lessonDatesInMonth("tuesday", "2026-07", [])).toEqual(JULY_TUESDAYS);
  });

  it("includes an off-pattern lesson that exists only as a row", () => {
    expect(lessonDatesInMonth("tuesday", "2026-07", ["2026-07-18"])).toEqual([
      "2026-07-07",
      "2026-07-14",
      "2026-07-18",
      "2026-07-21",
      "2026-07-28",
    ]);
  });

  it("does not double-list a pattern date that also has a row", () => {
    expect(lessonDatesInMonth("tuesday", "2026-07", ["2026-07-14"])).toEqual(
      JULY_TUESDAYS
    );
  });

  it("ignores an existing date outside the month", () => {
    expect(
      lessonDatesInMonth("tuesday", "2026-07", ["2026-06-30", "2026-08-04"])
    ).toEqual(JULY_TUESDAYS);
  });

  it("returns nothing for a malformed month rather than guessing one", () => {
    expect(lessonDatesInMonth("tuesday", "July", [])).toEqual([]);
    expect(lessonDatesInMonth("tuesday", "", ["2026-07-07"])).toEqual([]);
  });
});

describe("buildLessonRosters — the absence rule", () => {
  it("names the class's coach when there is no roster row", () => {
    const [lesson] = build([], []);
    expect(lesson.main).toEqual({
      coach_id: A,
      name: "Coach A",
      assigned: false,
      is_cover: false,
      row_id: null,
    });
  });

  it("still names the class's coach when the session row exists but is unrostered", () => {
    const [lesson] = build([{ id: "s1", session_date: "2026-07-07" }], []);
    expect(lesson.main.assigned).toBe(false);
    expect(lesson.main.coach_id).toBe(A);
    expect(lesson.session_id).toBe("s1");
  });

  it("leaves session_id null for a lesson nobody has touched", () => {
    const [lesson] = build([], []);
    expect(lesson.session_id).toBeNull();
  });
});

describe("buildLessonRosters — a cover", () => {
  const sessions = [{ id: "s2", session_date: "2026-07-14" }];
  const mainRow: SessionCoachRow = {
    id: "r1",
    lesson_session_id: "s2",
    coach_id: B,
  };

  it("marks a roster main who is not the class's coach as a cover", () => {
    const lessons = build(sessions, [mainRow]);
    expect(lessons[1].main).toEqual({
      coach_id: B,
      name: "Coach B",
      assigned: true,
      is_cover: true,
      row_id: "r1",
    });
  });

  it("does NOT mark the class's own coach as a cover when explicitly assigned", () => {
    const lessons = build(sessions, [{ ...mainRow, coach_id: A }]);
    expect(lessons[1].main.assigned).toBe(true);
    expect(lessons[1].main.is_cover).toBe(false);
  });

  it("confines the roster to its own lesson", () => {
    const lessons = build(sessions, [mainRow]);
    expect(lessons.map((l) => l.main.coach_id)).toEqual([A, B, A, A]);
  });

  it("falls back to a placeholder name rather than blanking an unreadable coach", () => {
    const lessons = build(sessions, [
      { ...mainRow, coach_id: "cccccccc-cccc-cccc-cccc-cccccccccccc" },
    ]);
    expect(lessons[1].main.name).toBe("Unknown coach");
  });
});

describe("buildLessonRosters — a class handed from B to A on 14 July", () => {
  const lessons = (rosterRows: SessionCoachRow[]) => buildLessonRosters({
    dates: JULY_TUESDAYS,
    dayOfWeek: "tuesday",
    sessions: [{ id: "s1", session_date: "2026-07-07" }, { id: "s2", session_date: "2026-07-14" }],
    rosterRows,
    coachNames: NAMES,
    classCoachOn: (date) => date < "2026-07-14" ? { id: B, name: "Coach B" } : { id: A, name: "Coach A" },
  });

  it("names the coach who had the class on each date", () => {
    expect(lessons([]).map((l) => l.main.name)).toEqual(["Coach B", "Coach A", "Coach A", "Coach A"]);
    expect(lessons([]).map((l) => l.class_coach.id)).toEqual([B, A, A, A]);
  });

  it("judges a cover against that date's coach, not today's", () => {
    const rows = lessons([
      { id: "r1", lesson_session_id: "s1", coach_id: A },
      { id: "r2", lesson_session_id: "s2", coach_id: A },
    ]);
    expect(rows.slice(0, 2).map((l) => l.main.is_cover)).toEqual([true, false]);
  });
});

describe("buildLessonRosters — off-pattern lessons", () => {
  it("flags a lesson that is not on the class's weekday", () => {
    const lessons = build(
      [{ id: "s4", session_date: "2026-07-18" }],
      [],
      ["2026-07-14", "2026-07-18"]
    );
    expect(lessons[0].off_pattern).toBe(false);
    expect(lessons[1].off_pattern).toBe(true);
  });
});

describe("buildLessonRosters — session_coaches is the SUBSTITUTE table now", () => {
  const sessions = [{ id: "s3", session_date: "2026-07-21" }];

  it("treats the single row for a lesson as its main, with no role to consult", () => {
    const lessons = build(sessions, [
      { id: "r2", lesson_session_id: "s3", coach_id: T },
    ]);
    expect(lessons[2].main.coach_id).toBe(T);
    expect(lessons[2].main.assigned).toBe(true);
    expect(lessons[2].main.is_cover).toBe(true);
    expect(lessons[2].main.row_id).toBe("r2");
  });

  it("exposes no shadow list at all — the shape is gone, not merely empty", () => {
    const lessons = build(sessions, []);
    expect("shadows" in lessons[2]).toBe(false);
  });

  it("still falls back to the class's coach when the lesson has no row", () => {
    const lessons = build(sessions, []);
    expect(lessons[2].main.coach_id).toBe(A);
    expect(lessons[2].main.assigned).toBe(false);
  });
});

describe("assignableClassShadows", () => {
  const coaches = [
    { id: A, name: "Coach A" },
    { id: B, name: "Coach B" },
    { id: T, name: "Trainee T" },
  ];

  it("never offers the class's own coach", () => {
    expect(assignableClassShadows(A, [], coaches).map((c) => c.id)).toEqual([
      B,
      T,
    ]);
  });

  it("excludes a coach who already has an ACTIVE assignment", () => {
    expect(assignableClassShadows(A, [T], coaches).map((c) => c.id)).toEqual([B]);
  });

  it("still offers a coach whose assignment has ENDED", () => {
    expect(assignableClassShadows(A, [], coaches).map((c) => c.id)).toContain(T);
  });
});
