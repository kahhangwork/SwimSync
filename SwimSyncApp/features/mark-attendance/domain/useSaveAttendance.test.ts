import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { MutableRefObject } from "react";
import { attendanceSaveErrorMessage } from "@/lib/attendanceSaveError";
import { buildAttendanceRows, hasUniformKeys } from "@/lib/attendancePayload";
import type { ResolvedSession } from "@/lib/attendanceSession";
import type { AttState, DBStatus, StudentRow } from "../types";
import {
  att,
  calledFns,
  calls,
  deferred,
  expectIdNeverSent,
  expectNoWrites,
  firstIndex,
  leaveScreen,
  repoMock,
  resetHarness,
  rpcMock,
  student,
  toasts,
  when,
  writesIn,
} from "../testing/saveHarness";

jest.mock("../dao/markAttendance.repo", () => require("../testing/saveHarness").repoMock);
jest.mock("../dao/markAttendance.rpc", () => require("../testing/saveHarness").rpcMock);
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: any) => sel(require("../testing/saveHarness").store),
}));
jest.mock("@/lib/confirm", () => ({
  confirmAction: (...a: any[]) => require("../testing/saveHarness").confirmAction(...a),
}));
jest.mock("@/lib/supabase", () => require("../testing/saveHarness").supabaseTripwire);

import { useSaveAttendance } from "./useSaveAttendance";

const CLASS = "class-1";
const DATE = "2026-09-05";
const OTHER = "2026-08-29";

const ANNA = student("s1", "Anna Tan");
const BEN = student("s2", "Ben Lim");

type Props = Parameters<typeof useSaveAttendance>[0];

function props(over: Partial<Props> = {}): Props {
  return {
    id: CLASS,
    date: DATE,
    students: [ANNA, BEN],
    attendance: { s1: att("present"), s2: att("present") },
    resolved: { date: DATE, sessionId: "sess-1" },
    setResolved: jest.fn(),
    shadowsHere: [],
    loadedStatuses: { current: {} } as MutableRefObject<Record<string, DBStatus | null>>,
    saw: (id) => ({ status: null, notice: `seen-${id}` }),
    onChanged: jest.fn(),
    leaveScreen,
    ...over,
  };
}

function setup(p: Props = props()) {
  const hook = renderHook(() => useSaveAttendance(p));
  return { ...hook, p };
}

async function runSave(result: { current: ReturnType<typeof useSaveAttendance> }) {
  await act(async () => {
    await result.current.handleSave();
  });
  return [...calls];
}

function upsertedRows(): ReturnType<typeof buildAttendanceRows> {
  const c = calls.filter((x) => x.fn === "upsertAttendance");
  expect(c).toHaveLength(1);
  return c[0].args[0] as ReturnType<typeof buildAttendanceRows>;
}

beforeEach(() => resetHarness());

describe("useSaveAttendance — the happy save (positive control)", () => {
  it("writes exactly the marked rows on this date's lesson, says so, and leaves", async () => {
    const { result } = setup();
    await runSave(result);

    expect(upsertedRows()).toEqual([
      { lesson_session_id: "sess-1", student_id: "s1", status: "present", marked_by: "profile-1", last_edited_by: "profile-1", screen_saw: { status: null, notice: "seen-s1" } },
      { lesson_session_id: "sess-1", student_id: "s2", status: "present", marked_by: "profile-1", last_edited_by: "profile-1", screen_saw: { status: null, notice: "seen-s2" } },
    ]);
    expect(toasts()).toContainEqual(["Attendance saved.", "success"]);
    expect(leaveScreen).toHaveBeenCalledTimes(1);
    expect(result.current.saving).toBe(false);
  });
});

describe("useSaveAttendance — guards and payload", () => {
  it("an unmarked child: the toast names them and nothing is written", async () => {
    const { result } = setup(props({ attendance: { s1: att("present"), s2: att("unmarked") } }));
    await runSave(result);

    expect(toasts()).toEqual([["Please mark attendance for Ben Lim.", "error"]]);
    expectNoWrites();
    expect(repoMock.loadCoachRecord).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  });

  it.each(["cancelled", "trial"] as const)("a %s mark with no sub-type: the sub-type toast, nothing written", async (top) => {
    const { result } = setup(props({ attendance: { s1: att("present"), s2: att(top, null) } }));
    await runSave(result);

    expect(toasts()).toEqual([["Please select a sub-type for Ben Lim.", "error"]]);
    expectNoWrites();
  });

  it("a holiday row needs no mark and is never in the payload", async () => {
    const HANA = student("h", "Hana Goh");
    const { result } = setup(
      props({
        students: [ANNA, BEN, HANA],
        attendance: { s1: att("present"), s2: att("present"), h: att("holiday") },
      })
    );
    await runSave(result);

    expect(upsertedRows().map((r) => r.student_id)).toEqual(["s1", "s2"]);
    expect(toasts()).toContainEqual(["Attendance saved.", "success"]);
  });

  it("every row carries the same keys, whatever its status (§7.67)", async () => {
    const CARA = student("s3", "Cara Ng");
    const DEV = student("s4", "Dev Raj", { isTrial: true });
    const { result } = setup(
      props({
        students: [ANNA, BEN, CARA, DEV],
        attendance: {
          s1: att("present"),
          s2: att("absent"),
          s3: att("cancelled", "rain"),
          s4: att("trial", "paid"),
        },
      })
    );
    await runSave(result);

    const rows = upsertedRows();
    expect(rows.map((r) => r.status)).toEqual(["present", "absent", "cancelled_rain", "trial_paid"]);
    expect(hasUniformKeys(rows)).toBe(true);
  });

  it("saving is true while the save is in flight, and false after", async () => {
    const coach = deferred<{ data: { id: string } | null; error: null }>();
    when("loadCoachRecord", () => coach.promise);
    const { result } = setup();

    let pending!: Promise<void>;
    act(() => {
      pending = result.current.handleSave();
    });
    await waitFor(() => expect(result.current.saving).toBe(true));

    await act(async () => {
      coach.resolve({ data: { id: "coach-1" }, error: null });
      await pending;
    });
    expect(result.current.saving).toBe(false);
  });
});

describe("useSaveAttendance — the right lesson (§7.64)", () => {
  it("a lesson resolved for THIS date is used as is", async () => {
    const { result } = setup();
    await runSave(result);

    expect(repoMock.loadSessionId).not.toHaveBeenCalled();
    expect(repoMock.createSession).not.toHaveBeenCalled();
    expect(upsertedRows().every((r) => r.lesson_session_id === "sess-1")).toBe(true);
  });

  it("the lesson's record was made after this screen opened: it is used, not made again", async () => {
    when("loadSessionId", async () => ({ data: { id: "sess-admin" }, error: null }));
    const { result, p } = setup(props({ resolved: { date: DATE, sessionId: null } }));
    await runSave(result);

    expect(repoMock.createSession).not.toHaveBeenCalled();
    expect(upsertedRows().every((r) => r.lesson_session_id === "sess-admin")).toBe(true);
    expect(p.setResolved).toHaveBeenCalledWith({ date: DATE, sessionId: "sess-admin" });
  });

  it("someone makes the record at the same moment: theirs is used", async () => {
    let made = false;
    when("loadSessionId", async () => ({ data: made ? { id: "sess-admin" } : null, error: null }));
    when("createSession", async () => {
      made = true;
      return { data: null, error: { code: "23505", message: "duplicate key" } };
    });
    const { result } = setup(props({ resolved: { date: DATE, sessionId: null } }));
    await runSave(result);

    expect(upsertedRows().every((r) => r.lesson_session_id === "sess-admin")).toBe(true);
    expect(toasts()).toEqual([["Attendance saved.", "success"]]);
  });

  it("this date with no lesson yet creates it", async () => {
    const { result, p } = setup(props({ resolved: { date: DATE, sessionId: null } }));
    await runSave(result);

    expect(repoMock.createSession).toHaveBeenCalledWith(CLASS, DATE);
    expect(upsertedRows().every((r) => r.lesson_session_id === "sess-new")).toBe(true);
    expect(p.setResolved).toHaveBeenCalledWith({ date: DATE, sessionId: "sess-new" });
  });

  it("a session resolved for ANOTHER date is never sent — the lesson is looked up from (class, date)", async () => {
    when("loadSessionId", async () => ({ data: { id: "sess-1" }, error: null }));
    const stale: ResolvedSession = { date: OTHER, sessionId: "sess-stale" };
    const { result } = setup(
      props({
        resolved: stale,
        shadowsHere: [{ coach_id: "c-sh", name: "Sam", present: false }],
        loadedStatuses: { current: { s1: "present" } },
        attendance: { s1: att("absent"), s2: att("present") },
      })
    );
    await runSave(result);

    expect(repoMock.loadSessionId).toHaveBeenCalledWith(CLASS, DATE);
    expect(upsertedRows().every((r) => r.lesson_session_id === "sess-1")).toBe(true);
    expect(calledFns()).toEqual(
      expect.arrayContaining(["upsertAttendance", "upsertAbsences", "insertAuditLog", "notifyCreditNotes"])
    );
    expectIdNeverSent("sess-stale");
  });

  it("stale with no lesson yet creates it, and remembers it for this date", async () => {
    const { result, p } = setup(props({ resolved: { date: OTHER, sessionId: "sess-stale" } }));
    await runSave(result);

    expect(repoMock.loadSessionId).toHaveBeenCalledWith(CLASS, DATE);
    expect(repoMock.createSession).toHaveBeenCalledWith(CLASS, DATE);
    expect(upsertedRows().every((r) => r.lesson_session_id === "sess-new")).toBe(true);
    expect(p.setResolved).toHaveBeenCalledWith({ date: DATE, sessionId: "sess-new" });
  });

  it("createSession failing says so, writes nothing and stays", async () => {
    when("createSession", async () => ({ data: null, error: { message: "x" } }));
    const { result } = setup(props({ resolved: { date: DATE, sessionId: null } }));
    await runSave(result);

    expect(toasts()).toEqual([["Could not create session record.", "error"]]);
    expect(repoMock.upsertAttendance).not.toHaveBeenCalled();
    expect(leaveScreen).not.toHaveBeenCalled();
    expect(result.current.saving).toBe(false);
  });

  it("no coach record: says so and writes nothing", async () => {
    when("loadCoachRecord", async () => ({ data: null, error: null }));
    const { result } = setup();
    await runSave(result);

    expect(toasts()).toEqual([["Could not find coach record.", "error"]]);
    expectNoWrites();
    expect(result.current.saving).toBe(false);
  });
});

describe("useSaveAttendance — failure paths", () => {
  it("each row carries what this screen saw", async () => {
    const { result } = setup();
    await runSave(result);
    expect(upsertedRows().map((r) => r.screen_saw)).toEqual([
      { status: null, notice: "seen-s1" },
      { status: null, notice: "seen-s2" },
    ]);
  });

  it.each(["AN001", "AN002", "TR003"])("%s: something changed meanwhile, so the screen is asked to show it, and nothing else is written", async (code) => {
    when("upsertAttendance", async () => ({ error: { code, message: "Ava changed.", details: "s1" } }));
    const { result, p } = setup();
    await runSave(result);
    expect(p.onChanged).toHaveBeenCalledWith("sess-1", { code, text: "Ava changed.", studentId: "s1" });
    expect(toasts()).toEqual([]);
    expect(writesIn()).toEqual(["upsertAttendance"]);
    expect(result.current.saving).toBe(false);
  });

  it("after a save the marks just saved are the ones this screen has seen", async () => {
    const loadedStatuses = { current: { s1: "absent" } as Record<string, DBStatus | null> };
    const { result } = setup(props({ loadedStatuses }));
    await runSave(result);
    expect(loadedStatuses.current).toEqual({ s1: "present", s2: "present" });
  });

  it("PK001 toasts the DB's own words and stops: no absences, no audit, no email, stays", async () => {
    const db = "Mark 3 Oct first — the package has 1 lesson left. (Ava · Dolphins Fri 4pm)";
    when("upsertAttendance", async () => ({ error: { code: "PK001", message: db } }));
    const { result } = setup();
    await runSave(result);

    expect(toasts()).toEqual([[db, "error"]]);
    for (const fn of ["upsertAbsences", "deleteAbsences", "insertAuditLog", "notifyCreditNotes", "leaveScreen"]) {
      expect(calledFns()).not.toContain(fn);
    }
    expect(calls.filter((c) => c.fn === "upsertAttendance")).toHaveLength(1);
    expect(result.current.saving).toBe(false);
  });

  it("CN001 says so and stops: no absences, no audit, no email, stays", async () => {
    when("upsertAttendance", async () => ({ error: { code: "CN001", message: "refused" } }));
    const { result } = setup(
      props({
        shadowsHere: [{ coach_id: "c-sh", name: "Sam", present: false }],
        loadedStatuses: { current: { s1: "present" } },
        attendance: { s1: att("absent"), s2: att("present") },
      })
    );
    await runSave(result);

    expect(attendanceSaveErrorMessage("CN001")).not.toBe(attendanceSaveErrorMessage(undefined));
    expect(toasts()).toEqual([[attendanceSaveErrorMessage("CN001"), "error"]]);
    for (const fn of ["upsertAbsences", "deleteAbsences", "insertAuditLog", "notifyCreditNotes", "leaveScreen"]) {
      expect(calledFns()).not.toContain(fn);
    }
    expect(result.current.saving).toBe(false);
  });

  it("a failed coaches-present write is named, and the attendance still counts as saved", async () => {
    when("upsertAbsences", async () => ({ error: { message: "month is sealed" } }));
    const { result } = setup(props({ shadowsHere: [{ coach_id: "c-sh", name: "Sam", present: false }] }));
    await runSave(result);

    expect(toasts()).toContainEqual([
      "Attendance saved, but the coaches-present list did not: month is sealed",
      "error",
    ]);
    expect(toasts()).toContainEqual(["Attendance saved.", "success"]);
    expect(leaveScreen).toHaveBeenCalledTimes(1);
  });
});

describe("useSaveAttendance — coaches present", () => {
  it("absences are written on the final session id: absent → upsert, present → delete", async () => {
    when("loadSessionId", async () => ({ data: { id: "sess-1" }, error: null }));
    const { result } = setup(
      props({
        resolved: { date: OTHER, sessionId: "sess-stale" },
        shadowsHere: [
          { coach_id: "c-away", name: "Sam", present: false },
          { coach_id: "c-here", name: "Kim", present: true },
        ],
      })
    );
    await runSave(result);

    expect(repoMock.upsertAbsences).toHaveBeenCalledWith([
      expect.objectContaining({ lesson_session_id: "sess-1", coach_id: "c-away", marked_by: "profile-1" }),
    ]);
    expect(repoMock.deleteAbsences).toHaveBeenCalledWith("sess-1", ["c-here"]);
  });

  it("no shadows: neither absence call is made", async () => {
    const { result } = setup();
    await runSave(result);

    expect(repoMock.upsertAbsences).not.toHaveBeenCalled();
    expect(repoMock.deleteAbsences).not.toHaveBeenCalled();
    expect(toasts()).toContainEqual(["Attendance saved.", "success"]);
  });
});

describe("useSaveAttendance — credit-note email and order", () => {
  it("a lesson that LEFT present asks for the credit-note email on this lesson", async () => {
    const { result, p } = setup(props({ attendance: { s1: att("absent"), s2: att("present") } }));
    p.loadedStatuses.current = { s1: "present", s2: "present" };
    await runSave(result);

    expect(rpcMock.notifyCreditNotes).toHaveBeenCalledWith("sess-1");
  });

  it("no lesson left a billable status: no credit-note call", async () => {
    const { result, p } = setup(props({ attendance: { s1: att("absent"), s2: att("present") } }));
    p.loadedStatuses.current = { s1: "absent", s2: "present" };
    await runSave(result);

    expect(rpcMock.notifyCreditNotes).not.toHaveBeenCalled();
    expect(toasts()).toContainEqual(["Attendance saved.", "success"]);
  });

  it("order: upsert → absences → audit → credit-note → success toast → leave", async () => {
    const { result, p } = setup(
      props({
        attendance: { s1: att("absent"), s2: att("present") },
        shadowsHere: [{ coach_id: "c-sh", name: "Sam", present: false }],
      })
    );
    p.loadedStatuses.current = { s1: "present" };
    await runSave(result);

    const saved = calls.findIndex((c) => c.fn === "showToast" && c.args[0] === "Attendance saved.");
    const order = [
      firstIndex("upsertAttendance"),
      firstIndex("upsertAbsences"),
      firstIndex("insertAuditLog"),
      firstIndex("notifyCreditNotes"),
      saved,
      firstIndex("leaveScreen"),
    ];
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(new Set(order).size).toBe(order.length);
  });

  it("the credit-note request is AWAITED before leaving", async () => {
    const notify = deferred<undefined>();
    when("notifyCreditNotes", () => notify.promise);
    const { result, p } = setup(props({ attendance: { s1: att("absent"), s2: att("present") } }));
    p.loadedStatuses.current = { s1: "present" };

    let pending!: Promise<void>;
    try {
      act(() => {
        pending = result.current.handleSave();
      });
      await waitFor(() => expect(rpcMock.notifyCreditNotes).toHaveBeenCalled());
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(leaveScreen).not.toHaveBeenCalled();
      expect(result.current.saving).toBe(true);
    } finally {
      await act(async () => {
        notify.resolve(undefined);
        await pending;
      });
    }
    expect(leaveScreen).toHaveBeenCalledTimes(1);
  });
});
