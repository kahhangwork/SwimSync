import {
  lessonProgress,
  isFinished,
  summariseStatuses,
  formatSummary,
  progressLabel,
  splitExpected,
  formatAttendees,
  type DbStatus,
  type LessonProgress,
} from "./attendanceSummary";

const ENDED = { hasEnded: true };
const RUNNING = { hasEnded: false };

describe("lessonProgress", () => {
  it("an empty roster is no-students, NEVER complete", () => {
    expect(lessonProgress([], undefined, ENDED)).toEqual({ kind: "no-students" });
    expect(lessonProgress([], new Set(), ENDED)).toEqual({ kind: "no-students" });
    expect(lessonProgress([], new Set(["ghost"]), ENDED)).toEqual({
      kind: "no-students",
    });
  });

  it("is upcoming when nothing is recorded and the lesson has not ended", () => {
    expect(lessonProgress(["a", "b"], undefined, RUNNING)).toEqual({
      kind: "upcoming",
    });
  });

  it("is unmarked once the lesson has ended with nothing recorded", () => {
    expect(lessonProgress(["a", "b"], undefined, ENDED)).toEqual({
      kind: "unmarked",
    });
  });

  it("shows progress mid-lesson rather than upcoming, once anything is marked", () => {
    expect(lessonProgress(["a", "b"], new Set(["a"]), RUNNING)).toEqual({
      kind: "partial",
      marked: 1,
      total: 2,
    });
  });

  it("is complete when every expected student has a row", () => {
    expect(lessonProgress(["a", "b"], new Set(["a", "b"]), ENDED)).toEqual({
      kind: "complete",
      total: 2,
    });
  });

  it("a departed student's row cannot complete a lesson they left", () => {
    expect(
      lessonProgress(["a", "b"], new Set(["a", "departed"]), ENDED)
    ).toEqual({ kind: "partial", marked: 1, total: 2 });
  });

  it("never reports more marked than expected", () => {
    const p = lessonProgress(["a"], new Set(["a", "x", "y"]), ENDED);
    expect(p).toEqual({ kind: "complete", total: 1 });
  });
});

describe("isFinished — the button's only escape hatch", () => {
  const ALL: LessonProgress[] = [
    { kind: "no-students" },
    { kind: "upcoming" },
    { kind: "unmarked" },
    { kind: "partial", marked: 1, total: 2 },
    { kind: "complete", total: 2 },
  ];

  it("is true for complete and false for every other state", () => {
    const finished = ALL.filter(isFinished).map((p) => p.kind);
    expect(finished).toEqual(["complete"]);
  });

  it("covers every kind the union can produce", () => {
    const kinds = ALL.map((p) => p.kind).sort();
    expect(kinds).toEqual([
      "complete",
      "no-students",
      "partial",
      "unmarked",
      "upcoming",
    ]);
  });
});

describe("summariseStatuses", () => {
  const statuses = (entries: [string, DbStatus][]) => new Map(entries);

  it("counts each status among the expected students", () => {
    expect(
      summariseStatuses(
        ["a", "b", "c"],
        statuses([
          ["a", "present"],
          ["b", "present"],
          ["c", "absent"],
        ])
      )
    ).toEqual([
      { status: "present", count: 2 },
      { status: "absent", count: 1 },
    ]);
  });

  it("omits statuses that did not occur", () => {
    const out = summariseStatuses(["a"], statuses([["a", "present"]]));
    expect(out).toEqual([{ status: "present", count: 1 }]);
  });

  it("keeps cancelled-rain and cancelled-coach apart", () => {
    expect(
      summariseStatuses(
        ["a", "b"],
        statuses([
          ["a", "cancelled_rain"],
          ["b", "cancelled_coach"],
        ])
      )
    ).toEqual([
      { status: "cancelled_rain", count: 1 },
      { status: "cancelled_coach", count: 1 },
    ]);
  });

  it("ignores rows for students who are not expected", () => {
    expect(
      summariseStatuses(
        ["a"],
        statuses([
          ["a", "present"],
          ["departed", "present"],
        ])
      )
    ).toEqual([{ status: "present", count: 1 }]);
  });

  it("orders by status, not by count, so the line does not reshuffle", () => {
    const out = summariseStatuses(
      ["a", "b", "c"],
      statuses([
        ["a", "absent"],
        ["b", "absent"],
        ["c", "present"],
      ])
    );
    expect(out.map((c) => c.status)).toEqual(["present", "absent"]);
  });

  it("is empty when nothing is recorded", () => {
    expect(summariseStatuses(["a", "b"], new Map())).toEqual([]);
  });
});

describe("formatSummary", () => {
  it("renders the example the user asked for", () => {
    expect(
      formatSummary([
        { status: "present", count: 3 },
        { status: "cancelled_rain", count: 2 },
      ])
    ).toBe("3 present · 2 cancelled (rain)");
  });

  it("renders a single status without a separator", () => {
    expect(formatSummary([{ status: "present", count: 2 }])).toBe("2 present");
  });

  it("is an empty string when nothing is recorded", () => {
    expect(formatSummary([])).toBe("");
  });

  it("labels every status the enum allows", () => {
    const all: DbStatus[] = [
      "present",
      "absent",
      "cancelled_rain",
      "cancelled_coach",
      "trial_paid",
      "trial_free",
    ];
    const out = formatSummary(all.map((status) => ({ status, count: 1 })));
    expect(out).toBe(
      "1 present · 1 absent · 1 cancelled (rain) · 1 cancelled (coach) · 1 trial (paid) · 1 trial (free)"
    );
  });
});

describe("progressLabel", () => {
  it("words each state the way the card shows it", () => {
    expect(progressLabel({ kind: "no-students" })).toBe("No students");
    expect(progressLabel({ kind: "upcoming" })).toBe("Upcoming");
    expect(progressLabel({ kind: "unmarked" })).toBe("Not marked");
    expect(progressLabel({ kind: "partial", marked: 3, total: 5 })).toBe(
      "3 of 5 marked"
    );
    expect(progressLabel({ kind: "complete", total: 2 })).toBe("Marked");
  });
});

describe("splitExpected", () => {
  it("students + guests always equals the chip's denominator", () => {
    const cases: { expected: string[]; booked: string[] }[] = [
      { expected: ["a", "b", "c"], booked: [] },
      { expected: ["a", "b", "c", "g1"], booked: ["g1"] },
      { expected: ["a", "g1", "g2"], booked: ["g1", "g2"] },
      { expected: ["g1"], booked: ["g1"] },
      { expected: [], booked: [] },
      { expected: ["a", "b"], booked: ["someone-else"] },
    ];

    for (const { expected, booked } of cases) {
      const { students, guests } = splitExpected(expected, booked);
      expect(students + guests).toBe(expected.length);

      const progress = lessonProgress(expected, new Set<string>(), ENDED);
      const denominator =
        progress.kind === "partial" || progress.kind === "complete"
          ? progress.total
          : expected.length;
      expect(students + guests).toBe(denominator);
    }
  });

  it("counts a booked child as a guest, not a student", () => {
    expect(splitExpected(["a", "b", "c", "g1"], ["g1"])).toEqual({
      students: 3,
      guests: 1,
    });
  });

  it("is all students when nobody is booked", () => {
    expect(splitExpected(["a", "b"], [])).toEqual({ students: 2, guests: 0 });
  });

  it("is all guests when only guests are expected (a trial-only lesson)", () => {
    expect(splitExpected(["g1", "g2"], ["g1", "g2"])).toEqual({
      students: 0,
      guests: 2,
    });
  });

  it("ignores bookings for other dates or other classes", () => {
    expect(splitExpected(["a", "b"], ["not-expected-here"])).toEqual({
      students: 2,
      guests: 0,
    });
  });

  it("counts a child who is both booked and expected exactly once", () => {
    const { students, guests } = splitExpected(["a", "g1"], ["g1", "g1"]);
    expect(students + guests).toBe(2);
    expect(guests).toBe(1);
  });

  it("never returns a negative student count", () => {
    const { students } = splitExpected(["g1"], ["g1", "g2", "g3"]);
    expect(students).toBe(0);
  });
});

describe("formatAttendees", () => {
  it("omits guests entirely when there are none", () => {
    expect(formatAttendees(4, 0)).toBe("4 students");
    expect(formatAttendees(1, 0)).toBe("1 student");
  });

  it("names guests separately from students", () => {
    expect(formatAttendees(4, 1)).toBe("4 students + 1 guest");
    expect(formatAttendees(2, 3)).toBe("2 students + 3 guests");
  });

  it("handles a lesson whose only attendees are guests", () => {
    expect(formatAttendees(0, 1)).toBe("0 students + 1 guest");
  });

  it("never renders a negative guest count", () => {
    expect(formatAttendees(3, -1)).toBe("3 students");
  });
});
