import { describe, it, expect } from "vitest";
import {
  computeClassCoverage,
  type CoverageClass,
  type CoverageEnrolment,
  type CoverageSession,
  type CoverageAttendance,
} from "./classCoverage";

const SATURDAY_CLASS: CoverageClass = {
  id: "c1",
  title: "Saturday Beginners",
  day_of_week: "saturday",
};

const TWO_STUDENTS: CoverageEnrolment[] = [
  {
    class_id: "c1",
    student_id: "s1",
    is_active: true,
    enrolled_at: "2026-06-01T02:00:00Z",
        unenrolled_at: null,
  },
  {
    class_id: "c1",
    student_id: "s2",
    is_active: true,
    enrolled_at: "2026-06-01T02:00:00Z",
        unenrolled_at: null,
  },
];

function fullyMarked(days: number[]): {
  sessions: CoverageSession[];
  attendance: CoverageAttendance[];
} {
  const sessions = days.map((d) => ({
    id: `sess-${d}`,
    class_id: "c1",
    session_date: `2026-07-${String(d).padStart(2, "0")}`,
  }));
  const attendance = days.flatMap((d) => [
    { lesson_session_id: `sess-${d}`, student_id: "s1" },
    { lesson_session_id: `sess-${d}`, student_id: "s2" },
  ]);
  return { sessions, attendance };
}

const AFTER_JULY = "2026-08-01";

describe("computeClassCoverage", () => {
  it("reports a fully marked month as complete", () => {
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      sessions,
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.expected).toBe(4);
    expect(cov.marked).toBe(4);
    expect(cov.missingDates).toEqual([]);
  });

  it("catches a Saturday that was never marked at all", () => {
    const { sessions, attendance } = fullyMarked([4, 11, 25]);
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      sessions,
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.expected).toBe(4);
    expect(cov.marked).toBe(3);
    expect(cov.missingDates).toEqual(["2026-07-18"]);
  });

  it("catches a session where only some students were marked", () => {
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const partial = attendance.filter(
      (a) => !(a.lesson_session_id === "sess-18" && a.student_id === "s2")
    );
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      sessions,
      partial,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.marked).toBe(3);
    expect(cov.missingDates).toEqual(["2026-07-18"]);
  });

  it("does not count future lessons in the current month as missing", () => {
    const { sessions, attendance } = fullyMarked([4, 11]);
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      sessions,
      attendance,
      "2026-07",
      "2026-07-15"
    );
    expect(cov.expected).toBe(2);
    expect(cov.marked).toBe(2);
    expect(cov.missingDates).toEqual([]);
  });

  it("does not expect lessons from before the class had any students", () => {
    const lateEnrolment: CoverageEnrolment[] = [
      {
        class_id: "c1",
        student_id: "s1",
        is_active: true,
        enrolled_at: "2026-07-15T02:00:00Z",
        unenrolled_at: null,
      },
    ];
    const sessions = [
      { id: "sess-18", class_id: "c1", session_date: "2026-07-18" },
      { id: "sess-25", class_id: "c1", session_date: "2026-07-25" },
    ];
    const attendance = [
      { lesson_session_id: "sess-18", student_id: "s1" },
      { lesson_session_id: "sess-25", student_id: "s1" },
    ];
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      lateEnrolment,
      sessions,
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.expected).toBe(2);
    expect(cov.missingDates).toEqual([]);
  });

  it("bounds enrolment dates in Singapore time", () => {
    const enrolment: CoverageEnrolment[] = [
      {
        class_id: "c1",
        student_id: "s1",
        is_active: true,
        enrolled_at: "2026-07-03T18:00:00Z",
        unenrolled_at: null,
      },
    ];
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      enrolment,
      [],
      [],
      "2026-07",
      AFTER_JULY
    );
    expect(cov.expected).toBe(4);
    expect(cov.missingDates).toEqual([
      "2026-07-04",
      "2026-07-11",
      "2026-07-18",
      "2026-07-25",
    ]);
  });

  it("an enrolment stamped late on a UTC Saturday begins on the SGT Sunday, so that Saturday is not expected", () => {
    const enrolment: CoverageEnrolment[] = [
      {
        class_id: "c1",
        student_id: "s1",
        is_active: true,
        enrolled_at: "2026-07-04T18:00:00Z",
        unenrolled_at: null,
      },
    ];
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      enrolment,
      [],
      [],
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toEqual(["2026-07-11", "2026-07-18", "2026-07-25"]);
    expect(cov.expected).toBe(3);
  });

  it("a child who joined mid-month is not owed marks at the class's earlier lessons", () => {
    const enrolments: CoverageEnrolment[] = [
      { class_id: "c1", student_id: "s1", is_active: true, enrolled_at: "2026-06-01T02:00:00Z", unenrolled_at: null },
      { class_id: "c1", student_id: "s2", is_active: true, enrolled_at: "2026-07-15T02:00:00Z", unenrolled_at: null },
    ];
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const marked = attendance.filter(
      (a) => a.student_id === "s1" || a.lesson_session_id === "sess-18" || a.lesson_session_id === "sess-25"
    );
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      enrolments,
      sessions,
      marked,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.expected).toBe(4);
    expect(cov.marked).toBe(4);
    expect(cov.missingDates).toEqual([]);
  });

  it("omits a class with no active students rather than calling it complete", () => {
    const unenrolled: CoverageEnrolment[] = [
      {
        class_id: "c1",
        student_id: "s1",
        is_active: false,
        enrolled_at: "2026-06-01T02:00:00Z",
        unenrolled_at: "2026-06-20T04:00:00Z",
      },
    ];
    expect(
      computeClassCoverage(
        [SATURDAY_CLASS],
        unenrolled,
        [],
        [],
        "2026-07",
        AFTER_JULY
      )
    ).toEqual([]);
  });

  it("keeps classes independent", () => {
    const sundayClass: CoverageClass = {
      id: "c2",
      title: "Sunday Advanced",
      day_of_week: "sunday",
    };
    const enrolments: CoverageEnrolment[] = [
      ...TWO_STUDENTS,
      {
        class_id: "c2",
        student_id: "s3",
        is_active: true,
        enrolled_at: "2026-06-01T02:00:00Z",
        unenrolled_at: null,
      },
    ];
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const result = computeClassCoverage(
      [SATURDAY_CLASS, sundayClass],
      enrolments,
      sessions,
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(result).toHaveLength(2);
    expect(result[0].missingDates).toEqual([]);
    expect(result[1].expected).toBe(4);
    expect(result[1].marked).toBe(0);
  });

  it("returns nothing for a malformed billing month", () => {
    expect(
      computeClassCoverage([SATURDAY_CLASS], TWO_STUDENTS, [], [], "nope", AFTER_JULY)
    ).toEqual([]);
  });
});

describe("trial bookings", () => {
  const cls = [{ id: "c1", title: "Sat Group", day_of_week: "saturday" as const }];
  const enrolled = [
    { class_id: "c1", student_id: "s1", is_active: true, enrolled_at: "2026-01-01", unenrolled_at: null },
  ];
  const sess1 = { id: "sess1", class_id: "c1", session_date: "2026-08-01" };
  const booking = [
    { class_id: "c1", student_id: "trial1", session_date: "2026-08-01" },
  ];

  it("reports a booked-but-unmarked trial as a missing lesson", () => {
    const out = computeClassCoverage(
      cls, enrolled, [sess1],
      [{ lesson_session_id: "sess1", student_id: "s1" }],
      "2026-08", "2026-08-31", booking
    );
    expect(out[0].missingDates).toContain("2026-08-01");
  });

  it("clears once the trial is marked", () => {
    const out = computeClassCoverage(
      cls, enrolled, [sess1],
      [
        { lesson_session_id: "sess1", student_id: "s1" },
        { lesson_session_id: "sess1", student_id: "trial1" },
      ],
      "2026-08", "2026-08-31", booking
    );
    expect(out[0].missingDates).not.toContain("2026-08-01");
  });

  it("does not expect a booked child at the class's other lessons", () => {
    const out = computeClassCoverage(
      cls, enrolled,
      [sess1, { id: "sess2", class_id: "c1", session_date: "2026-08-08" }],
      [
        { lesson_session_id: "sess1", student_id: "s1" },
        { lesson_session_id: "sess1", student_id: "trial1" },
        { lesson_session_id: "sess2", student_id: "s1" },
      ],
      "2026-08", "2026-08-31", booking
    );
    expect(out[0].missingDates).not.toContain("2026-08-08");
  });

  it("is unchanged when a business has no bookings", () => {
    const out = computeClassCoverage(
      cls, enrolled, [sess1],
      [{ lesson_session_id: "sess1", student_id: "s1" }],
      "2026-08", "2026-08-31"
    );
    expect(out[0].missingDates).not.toContain("2026-08-01");
  });

  it("reports a booked-but-unmarked MAKE-UP guest as a missing lesson", () => {
    const makeup = [
      { class_id: "c1", student_id: "guest1", session_date: "2026-08-01" },
    ];
    const out = computeClassCoverage(
      cls, enrolled, [sess1],
      [{ lesson_session_id: "sess1", student_id: "s1" }],
      "2026-08", "2026-08-31",
      [...booking, ...makeup]
    );
    expect(out[0].missingDates).toContain("2026-08-01");

    const marked = computeClassCoverage(
      cls, enrolled, [sess1],
      [
        { lesson_session_id: "sess1", student_id: "s1" },
        { lesson_session_id: "sess1", student_id: "trial1" },
        { lesson_session_id: "sess1", student_id: "guest1" },
      ],
      "2026-08", "2026-08-31",
      [...booking, ...makeup]
    );
    expect(marked[0].missingDates).not.toContain("2026-08-01");
  });
});

describe("sessions that exist join the expected set", () => {
  const EXTRA = { id: "sess-extra", class_id: "c1", session_date: "2026-07-08" };

  it("reports an unmarked OFF-PATTERN extra lesson", () => {
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      [...sessions, EXTRA],
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toContain("2026-07-08");
  });

  it("clears once the extra lesson is marked", () => {
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      [...sessions, EXTRA],
      [
        ...attendance,
        { lesson_session_id: "sess-extra", student_id: "s1" },
        { lesson_session_id: "sess-extra", student_id: "s2" },
      ],
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).not.toContain("2026-07-08");
  });

  it("does not skip a class whose ONLY lesson that month is an extra", () => {
    const lateJoiner: CoverageEnrolment[] = [
      {
        class_id: "c1",
        student_id: "s1",
        is_active: true,
        enrolled_at: "2026-07-27T02:00:00Z",
        unenrolled_at: null,
      },
    ];
    const out = computeClassCoverage(
      [SATURDAY_CLASS],
      lateJoiner,
      [{ id: "sess-w", class_id: "c1", session_date: "2026-07-29" }],
      [],
      "2026-07",
      AFTER_JULY
    );
    expect(out).toHaveLength(1);
    expect(out[0].missingDates).toEqual(["2026-07-29"]);
  });

  it("clamping session dates is a no-op on an ended month", () => {
    const { sessions, attendance } = fullyMarked([4, 11, 18, 25]);
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      [...sessions, { id: "s-last", class_id: "c1", session_date: "2026-07-31" }],
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toContain("2026-07-31");
  });

  it("does not report a FUTURE session in the current month", () => {
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      TWO_STUDENTS,
      [{ id: "s-future", class_id: "c1", session_date: "2026-07-18" }],
      [],
      "2026-07",
      "2026-07-10"
    );
    expect(cov?.missingDates ?? []).not.toContain("2026-07-18");
  });

  it("does not count a session from before anyone was enrolled", () => {
    const lateJoiner: CoverageEnrolment[] = [
      {
        class_id: "c1",
        student_id: "s1",
        is_active: true,
        enrolled_at: "2026-07-20T02:00:00Z",
        unenrolled_at: null,
      },
    ];
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      lateJoiner,
      [
        { id: "s-early", class_id: "c1", session_date: "2026-07-04" },
        { id: "s-25", class_id: "c1", session_date: "2026-07-25" },
      ],
      [{ lesson_session_id: "s-25", student_id: "s1" }],
      "2026-07",
      AFTER_JULY
    );
    expect(cov.expected).toBe(1);
    expect(cov.marked).toBe(1);
    expect(cov.missingDates).toEqual([]);
  });
});

describe("a retired class is checked, but only up to its deactivation", () => {
  const RETIRED: CoverageClass = {
    ...SATURDAY_CLASS,
    is_active: false,
    deactivated_at: "2026-07-06",
  };

  it("expects no lesson after the day it stopped being schedulable", () => {
    const { sessions, attendance } = fullyMarked([4]);
    const [cov] = computeClassCoverage(
      [RETIRED],
      TWO_STUDENTS,
      sessions,
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toEqual([]);
    expect(cov.expected).toBe(1);
  });

  it("still reports a lesson that GENUINELY RAN after deactivation", () => {
    const { sessions, attendance } = fullyMarked([4]);
    const [cov] = computeClassCoverage(
      [RETIRED],
      TWO_STUDENTS,
      [...sessions, { id: "s-after", class_id: "c1", session_date: "2026-07-18" }],
      attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toEqual(["2026-07-18"]);
  });

  it("an inactive class with NO recorded date expects nothing", () => {
    const [cov] = computeClassCoverage(
      [{ ...SATURDAY_CLASS, is_active: false, deactivated_at: null }],
      TWO_STUDENTS,
      [],
      [],
      "2026-07",
      AFTER_JULY
    );
    expect(cov).toBeUndefined();
  });
});

describe("computeClassCoverage — ended enrolment spans", () => {
  const leftOn = (unenrolled_at: string): CoverageEnrolment[] => [
    {
      class_id: "c1",
      student_id: "s1",
      is_active: false,
      enrolled_at: "2026-06-01T02:00:00Z",
      unenrolled_at,
    },
  ];
  const markedOn4th = {
    sessions: [{ id: "sess-4", class_id: "c1", session_date: "2026-07-04" }],
    attendance: [{ lesson_session_id: "sess-4", student_id: "s1" }],
  };

  it("T1: names the untouched lesson inside a departed child's span (active class)", () => {
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      leftOn("2026-07-14T04:00:00Z"),
      markedOn4th.sessions,
      markedOn4th.attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov).toMatchObject({ classId: "c1", expected: 2, marked: 1 });
    expect(cov.missingDates).toEqual(["2026-07-11"]);
  });

  it("T2: does the same for a RETIRED class, and nothing after it retired", () => {
    const [cov] = computeClassCoverage(
      [{ ...SATURDAY_CLASS, is_active: false, deactivated_at: "2026-07-16T04:00:00Z" }],
      leftOn("2026-07-14T04:00:00Z"),
      markedOn4th.sessions,
      markedOn4th.attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toEqual(["2026-07-11"]);
    expect(cov.expected).toBe(2);
  });

  it("T4: omits a class whose spans all ended BEFORE the month (no '0 of 0' row)", () => {
    expect(
      computeClassCoverage(
        [SATURDAY_CLASS],
        leftOn("2026-06-20T04:00:00Z"),
        [],
        [],
        "2026-07",
        AFTER_JULY
      )
    ).toEqual([]);
  });

  it("T6a: a child who left at 07:30 SGT ON a lesson day is still expected that day", () => {
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      leftOn("2026-07-10T23:30:00Z"),
      markedOn4th.sessions,
      markedOn4th.attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov.missingDates).toEqual(["2026-07-11"]);
  });

  it("T6b: a child who left the evening BEFORE a lesson day is not expected at it", () => {
    const [cov] = computeClassCoverage(
      [SATURDAY_CLASS],
      leftOn("2026-07-10T15:00:00Z"),
      markedOn4th.sessions,
      markedOn4th.attendance,
      "2026-07",
      AFTER_JULY
    );
    expect(cov).toMatchObject({ expected: 1, marked: 1, missingDates: [] });
  });
});
