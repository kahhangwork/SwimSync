import { buildSchedule, applyCoveredOut, type ScheduleInput } from "./scheduleRows";
import { sessionIndex, bookedIndex, type CoachClass } from "./scheduleIndex";
import type { BacklogItem, WeekLesson } from "../types";

const cls = (id: string, day: string, enrolled: string[] = [], extra: Record<string, unknown> = {}) => ({
  id,
  title: `Class ${id}`,
  day_of_week: day,
  start_time: "16:00:00",
  end_time: "17:00:00",
  location_id: "loc1",
  locations: { name: "Pool" },
  student_class_enrolments: enrolled.map((sid) => ({
    student_id: sid,
    is_active: true,
    enrolled_at: "2026-09-01T08:00:00+08:00",
    unenrolled_at: null,
  })),
  ...extra,
});

function input(over: Partial<ScheduleInput> & { sessions?: any[]; bookings?: any[] }): ScheduleInput {
  const { sessionByClassDate, sessionDatesByClass } = sessionIndex(over.sessions ?? []);
  return {
    coachClasses: [],
    sessionByClassDate,
    sessionDatesByClass,
    bookedByClassDate: bookedIndex(over.bookings ?? [], []),
    rosteredDates: new Map(),
    assignmentByLesson: new Map(),
    weekStart: "2026-09-21",
    weekEnd: "2026-09-27",
    backlogFrom: "2026-09-01",
    todayDate: "2026-09-23",
    nowMins: 12 * 60,
    ...over,
  };
}
const owned = (c: any): CoachClass => ({ cls: c, owned: true, shadowed: false });
const covered = (c: any): CoachClass => ({ cls: c, owned: false, shadowed: false });
const shadowed = (c: any): CoachClass => ({ cls: c, owned: false, shadowed: true });
const dates = (xs: { date: string }[]) => xs.map((x) => x.date);

describe("buildSchedule (characterisation)", () => {
  it("1. owned class: the weekday recurrence, plus an off-weekday session date and a booking date", () => {
    const r = buildSchedule(
      input({
        coachClasses: [owned(cls("c1", "monday", ["s1"]))],
        sessions: [{ id: "x", class_id: "c1", session_date: "2026-09-24", cancelled_at: null, attendance: [] }],
        bookings: [{ class_id: "c1", student_id: "g1", session_date: "2026-09-26" }],
      })
    );
    expect(dates(r.lessons)).toEqual(["2026-09-21", "2026-09-24", "2026-09-26"]);
    expect(r.lessons.every((l) => l.role === "owner")).toBe(true);
  });

  it("2. covered class: ONLY the rostered dates, never the recurrence", () => {
    const r = buildSchedule(
      input({
        coachClasses: [covered(cls("c2", "tuesday", ["s1"]))],
        rosteredDates: new Map([["c2", ["2026-09-22"]]]),
        assignmentByLesson: new Map([["c2:2026-09-22", {}]]),
      })
    );
    expect(dates(r.lessons)).toEqual(["2026-09-22"]);
    expect(r.lessons[0].role).toBe("cover");
  });

  it("2b. covered class across two weeks: one rostered Tuesday is one card, not every Tuesday", () => {
    const r = buildSchedule(
      input({
        coachClasses: [covered(cls("c2", "tuesday", ["s1"]))],
        rosteredDates: new Map([["c2", ["2026-09-22"]]]),
        assignmentByLesson: new Map([["c2:2026-09-22", {}]]),
        weekStart: "2026-09-21",
        weekEnd: "2026-10-04",
      })
    );
    expect(dates(r.lessons)).toEqual(["2026-09-22"]);
  });

  it("2c. covered class rostered off its weekday: the rostered date, not the class's weekday", () => {
    const r = buildSchedule(
      input({
        coachClasses: [covered(cls("c2", "tuesday", ["s1"]))],
        rosteredDates: new Map([["c2", ["2026-09-24"]]]),
        assignmentByLesson: new Map([["c2:2026-09-24", {}]]),
      })
    );
    expect(dates(r.lessons)).toEqual(["2026-09-24"]);
  });

  it("3a. shadowed class, no assignment: whole recurrence as `shadow`, never nagged, never probed", () => {
    const r = buildSchedule(
      input({
        coachClasses: [shadowed(cls("c3", "monday", ["s1"]))],
        sessions: [{ id: "sess21", class_id: "c3", session_date: "2026-09-21", cancelled_at: null, attendance: [] }],
      })
    );
    expect(dates(r.lessons)).toEqual(["2026-09-21"]);
    expect(r.lessons[0].role).toBe("shadow");
    expect(r.backlogItems).toEqual([]);
    expect(r.probeIds).toEqual([]);
  });

  it("3b. shadowed class + a substitute row on ONE date: SUBSTITUTE BEATS SHADOW — that date is nagged, still not probed", () => {
    const r = buildSchedule(
      input({
        coachClasses: [shadowed(cls("c3", "monday", ["s1"]))],
        rosteredDates: new Map([["c3", ["2026-09-14"]]]),
        assignmentByLesson: new Map([["c3:2026-09-14", {}]]),
        sessions: [{ id: "sess14", class_id: "c3", session_date: "2026-09-14", cancelled_at: null, attendance: [] }],
      })
    );
    expect(dates(r.backlogItems)).toEqual(["2026-09-14"]);
    expect(r.probeIds).toEqual([]);
  });

  it("4. backlog: unmarked past lessons in, fully marked out, today's out until it ENDS", () => {
    const base = {
      coachClasses: [owned(cls("c1", "monday", ["s1"]))],
      todayDate: "2026-09-21",
      sessions: [
        {
          id: "sess14",
          class_id: "c1",
          session_date: "2026-09-14",
          cancelled_at: null,
          attendance: [{ student_id: "s1", status: "present" }],
        },
      ],
    };
    const before = buildSchedule(input({ ...base, nowMins: 16 * 60 }));
    expect(dates(before.backlogItems)).toEqual(["2026-09-07"]);
    expect(before.backlogItems[0].progress).toEqual({ kind: "unmarked" });

    const after = buildSchedule(input({ ...base, nowMins: 18 * 60 }));
    expect(dates(after.backlogItems)).toEqual(["2026-09-07", "2026-09-21"]);
  });

  it("4b. backlog: a class nobody is expected at is never nagged", () => {
    const r = buildSchedule(input({ coachClasses: [owned(cls("c1", "monday", []))] }));
    expect(r.backlogItems).toEqual([]);
    expect(r.lessons[0].progress).toEqual({ kind: "no-students" });
  });

  it("5. §7.97: a trial booked BEFORE the class's first enrolment, above the floor, is IN the backlog", () => {
    const c = cls("c5", "wednesday");
    c.student_class_enrolments = [
      { student_id: "s1", is_active: true, enrolled_at: "2026-08-01T08:00:00+08:00", unenrolled_at: null },
    ];
    const r = buildSchedule(
      input({
        coachClasses: [owned(c)],
        bookings: [{ class_id: "c5", student_id: "t1", session_date: "2026-07-15" }],
        backlogFrom: "2026-07-01",
        weekStart: "2026-08-17",
        weekEnd: "2026-08-23",
        todayDate: "2026-08-20",
        nowMins: 0,
      })
    );
    const trial = r.backlogItems.find((b) => b.date === "2026-07-15");
    expect(trial?.progress).toEqual({ kind: "unmarked" });
    expect(dates(r.backlogItems).filter((d) => d.startsWith("2026-07"))).toEqual(["2026-07-15"]);
    expect(dates(r.backlogItems)).toEqual(["2026-07-15", "2026-08-05", "2026-08-12", "2026-08-19"]);
  });

  it("6. an admin-cancelled lesson owes enrolled students nothing — but a guest on it is still owed a mark", () => {
    const sessions = [{ id: "c14", class_id: "c1", session_date: "2026-09-14", cancelled_at: "2026-09-10T10:00:00+08:00", attendance: [] }];
    const plain = buildSchedule(input({ coachClasses: [owned(cls("c1", "monday", ["s1"]))], sessions }));
    expect(dates(plain.backlogItems)).toEqual(["2026-09-07", "2026-09-21"]);

    const withGuest = buildSchedule(
      input({
        coachClasses: [owned(cls("c1", "monday", ["s1"]))],
        sessions,
        bookings: [{ class_id: "c1", student_id: "g1", session_date: "2026-09-14" }],
      })
    );
    expect(dates(withGuest.backlogItems)).toEqual(["2026-09-07", "2026-09-14", "2026-09-21"]);
  });

  it("7. probeIds: a lesson in BOTH the week and the backlog is pushed TWICE (week pass first), raw", () => {
    const r = buildSchedule(
      input({
        coachClasses: [owned(cls("c1", "monday", ["s1"]))],
        todayDate: "2026-09-21",
        nowMins: 18 * 60,
        backlogFrom: "2026-09-21",
        sessions: [{ id: "sess21", class_id: "c1", session_date: "2026-09-21", cancelled_at: null, attendance: [] }],
      })
    );
    expect(r.probeIds).toEqual(["sess21", "sess21"]);
  });

  it("7b. probeIds: a fully marked owned week lesson is probed too: another coach may have marked it", () => {
    const r = buildSchedule(
      input({
        coachClasses: [owned(cls("c1", "monday", ["s1"]))],
        sessions: [
          {
            id: "sessM",
            class_id: "c1",
            session_date: "2026-09-21",
            cancelled_at: null,
            attendance: [{ student_id: "s1", status: "present" }],
          },
        ],
      })
    );
    expect(dates(r.lessons)).toEqual(["2026-09-21"]);
    expect(r.lessons[0].sessionId).toBe("sessM");
    expect(r.probeIds).toEqual(["sessM"]);
  });

  it("10. a card's students + guests split sums to who is expected (the 2+1 rule)", () => {
    const r = buildSchedule(
      input({
        coachClasses: [owned(cls("c1", "monday", ["s1", "s2"]))],
        bookings: [{ class_id: "c1", student_id: "g1", session_date: "2026-09-21" }],
      })
    );
    const card = r.lessons.find((l) => l.date === "2026-09-21")!;
    expect([card.students, card.guests]).toEqual([2, 1]);
  });
});

describe("what Today and Week show on a card", () => {
  const sessions = [
    {
      id: "sess21",
      class_id: "c1",
      session_date: "2026-09-21",
      cancelled_at: "2026-09-20T00:00:00+08:00",
      cancellation_reason: "Pool closed",
      attendance: [],
    },
  ];
  const named = { colour: "sky", locations: { name: "Pool", address: "1 Pool Rd" } };

  it("names, guests, saved marks, notices, colour and address travel with the lesson", () => {
    const r = buildSchedule(
      input({
        coachClasses: [owned(cls("c1", "monday", ["s1", "s2"], named))],
        sessions: [{ ...sessions[0], cancelled_at: null, cancellation_reason: null, attendance: [{ student_id: "s1", status: "present" }] }],
        bookings: [
          { class_id: "c1", student_id: "g1", session_date: "2026-09-21" },
          { class_id: "c1", student_id: "m1", session_date: "2026-09-21" },
        ],
        makeups: new Set(["c1:2026-09-21:m1"]),
        names: new Map([["s1", "Anna Tan"], ["s2", "Ben Lim"], ["g1", "Gus Ho"], ["m1", "Mak Ong"]]),
        notices: new Map([["c1:2026-09-21", new Set(["s2", "stranger"])]]),
      })
    );
    const l = r.lessons[0];
    expect(l.children).toEqual([
      { id: "s1", name: "Anna Tan", guest: null, status: "present" },
      { id: "s2", name: "Ben Lim", guest: null, status: null },
      { id: "m1", name: "Mak Ong", guest: "Make-up", status: null },
      { id: "g1", name: "Gus Ho", guest: "Trial", status: null },
    ]);
    expect([l.told, l.colour, l.address, l.cancelReason]).toEqual([["s2"], "sky", "1 Pool Rd", null]);
  });

  it("a lesson the school cancelled carries its reason, and a past unmarked lesson carries its own card", () => {
    const cancelled = buildSchedule(input({ coachClasses: [owned(cls("c1", "monday", ["s1"]))], sessions }));
    const l = cancelled.lessons[0];
    expect([l.cancelled, l.cancelReason]).toEqual([true, "Pool closed"]);
    expect([l.students, l.children.map((c) => c.id)]).toEqual([0, ["s1"]]);
    expect(cancelled.backlogItems.map((b) => b.date)).not.toContain("2026-09-21");
    const behind = buildSchedule(input({ coachClasses: [owned(cls("c1", "monday", ["s1"], named))] }));
    expect(behind.backlogItems.map((b) => [b.date, b.lesson.date, b.lesson.colour])).toContainEqual(["2026-09-14", "2026-09-14", "sky"]);
  });
});

describe("applyCoveredOut (characterisation) — case 8", () => {
  const item = (date: string, session_id: string | null): BacklogItem => ({
    class_id: "c1",
    class_title: "C",
    date,
    session_id,
    progress: { kind: "unmarked" },
    summary: "",
    lesson: { classId: "c1", date } as WeekLesson,
  });
  const card = (sessionId: string | null, role: WeekLesson["role"]): WeekLesson =>
    ({ classId: "c1", date: "2026-09-21", sessionId, role } as WeekLesson);

  it("a covered-out session leaves the backlog; an OWNER card flips to `covered`; others untouched; newest first", () => {
    const r = applyCoveredOut(
      [item("2026-09-07", "a"), item("2026-09-14", "b"), item("2026-09-01", null)],
      [card("b", "owner"), card("b", "shadow"), card("c", "owner")],
      new Set(["b"])
    );
    expect(dates(r.ownBacklog)).toEqual(["2026-09-07", "2026-09-01"]);
    expect(r.weekCards.map((c) => c.role)).toEqual(["covered", "shadow", "owner"]);
  });
});
