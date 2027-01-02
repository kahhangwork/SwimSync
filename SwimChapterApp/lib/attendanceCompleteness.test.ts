import {
  isLessonFullyMarked,
  countMarked,
  unmarkedStudents,
  unmarkedDates,
  studentsEnrolledOn,
  expectedStudentsOn,
  type EnrolmentSpan,
} from "./attendanceCompleteness";

const open = (studentId: string, from: string): EnrolmentSpan => ({
  studentId,
  from,
  until: null,
});

describe("isLessonFullyMarked", () => {
  it("is true only when every expected student has a row", () => {
    expect(isLessonFullyMarked(["a", "b"], new Set(["a", "b"]))).toBe(true);
    expect(isLessonFullyMarked(["a", "b"], new Set(["a"]))).toBe(false);
  });

  it("treats a missing session as unmarked", () => {
    expect(isLessonFullyMarked(["a"], undefined)).toBe(false);
  });

  it("is vacuously true when nobody is expected", () => {
    expect(isLessonFullyMarked([], undefined)).toBe(true);
    expect(isLessonFullyMarked([], new Set())).toBe(true);
  });

  it("ignores rows belonging to students who were not expected", () => {
    expect(isLessonFullyMarked(["a"], new Set(["x"]))).toBe(false);
  });
});

describe("countMarked", () => {
  it("counts only students who were expected", () => {
    expect(countMarked(["a", "b"], new Set(["a", "x"]))).toBe(1);
    expect(countMarked(["a"], undefined)).toBe(0);
  });
});

describe("unmarkedStudents", () => {
  it("returns everyone when there is no session", () => {
    expect(unmarkedStudents(["a", "b"], undefined)).toEqual(["a", "b"]);
  });

  it("returns only those missing a row", () => {
    expect(unmarkedStudents(["a", "b"], new Set(["a"]))).toEqual(["b"]);
  });
});

describe("studentsEnrolledOn", () => {
  it("excludes a student who had not joined yet", () => {
    const spans = [open("aisha", "2026-06-20")];
    expect(studentsEnrolledOn("2026-03-14", spans)).toEqual([]);
    expect(studentsEnrolledOn("2026-06-27", spans)).toEqual(["aisha"]);
  });

  it("includes a student on the day they joined and the day they left", () => {
    const spans = [{ studentId: "a", from: "2026-05-02", until: "2026-05-16" }];
    expect(studentsEnrolledOn("2026-05-02", spans)).toEqual(["a"]);
    expect(studentsEnrolledOn("2026-05-16", spans)).toEqual(["a"]);
    expect(studentsEnrolledOn("2026-05-01", spans)).toEqual([]);
    expect(studentsEnrolledOn("2026-05-17", spans)).toEqual([]);
  });

  it("includes a trial walk-in on their single day", () => {
    const spans = [
      { studentId: "walkin", from: "2026-05-09", until: "2026-05-09" },
    ];
    expect(studentsEnrolledOn("2026-05-09", spans)).toEqual(["walkin"]);
    expect(studentsEnrolledOn("2026-05-10", spans)).toEqual([]);
  });

  it("dedupes a student who unenrolled and re-enrolled", () => {
    const spans = [
      { studentId: "a", from: "2026-01-01", until: "2026-03-01" },
      { studentId: "a", from: "2026-03-01", until: null },
    ];
    expect(studentsEnrolledOn("2026-03-01", spans)).toEqual(["a"]);
  });
});

describe("expectedStudentsOn", () => {
  it("is the students enrolled on that date", () => {
    const spans = [open("a", "2026-01-01"), open("b", "2026-01-20")];
    expect(expectedStudentsOn("2026-01-10", spans, new Map())).toEqual(["a"]);
    expect(expectedStudentsOn("2026-01-24", spans, new Map())).toEqual([
      "a",
      "b",
    ]);
  });

  it("adds a trial booked on that date, and only that date", () => {
    const spans = [open("a", "2026-01-01")];
    const booked = new Map([["2026-01-10", ["guest"]]]);
    expect(expectedStudentsOn("2026-01-10", spans, booked)).toEqual([
      "a",
      "guest",
    ]);
    expect(expectedStudentsOn("2026-01-17", spans, booked)).toEqual(["a"]);
  });

  it("dedupes a booked child who has since enrolled", () => {
    const spans = [open("guest", "2026-01-01")];
    const booked = new Map([["2026-01-10", ["guest"]]]);
    expect(expectedStudentsOn("2026-01-10", spans, booked)).toEqual(["guest"]);
  });
});

describe("unmarkedDates", () => {
  it("reports a date with no session at all", () => {
    const marked = new Map([["2026-01-03", new Set(["a"])]]);
    const spans = [open("a", "2025-12-01")];
    expect(unmarkedDates(["2026-01-03", "2026-01-10"], marked, spans)).toEqual([
      "2026-01-10",
    ]);
  });

  it("reports a partially marked date", () => {
    const marked = new Map([["2026-01-03", new Set(["a"])]]);
    const spans = [open("a", "2025-12-01"), open("b", "2025-12-01")];
    expect(unmarkedDates(["2026-01-03"], marked, spans)).toEqual(["2026-01-03"]);
  });

  it("does NOT report a lesson from before a student joined", () => {
    const marked = new Map([
      ["2026-01-03", new Set(["a"])],
      ["2026-01-24", new Set(["a", "b"])],
    ]);
    const spans = [open("a", "2025-12-01"), open("b", "2026-01-20")];
    expect(unmarkedDates(["2026-01-03", "2026-01-24"], marked, spans)).toEqual(
      []
    );
  });

  it("returns nothing when nobody was ever enrolled", () => {
    expect(unmarkedDates(["2026-01-03"], new Map(), [])).toEqual([]);
  });

  it("returns ascending dates", () => {
    const spans = [open("a", "2025-12-01")];
    const out = unmarkedDates(["2026-01-24", "2026-01-03"], new Map(), spans);
    expect(out).toEqual(["2026-01-03", "2026-01-24"]);
  });
});

describe("an empty expected set is vacuously marked — invoicing depends on this", () => {
  it("is marked when there is no session at all", () => {
    expect(isLessonFullyMarked([], undefined)).toBe(true);
  });

  it("is marked when a session exists with no rows", () => {
    expect(isLessonFullyMarked([], new Set())).toBe(true);
  });

  it("unmarkedDates skips a date nobody was expected at", () => {
    const dates = ["2026-07-05", "2026-07-12"];
    expect(
      unmarkedDates(dates, new Map(), [
        { studentId: "late", from: "2026-07-10", until: null },
      ])
    ).toEqual(["2026-07-12"]);
  });
});
