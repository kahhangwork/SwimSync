import { act, renderHook } from "@testing-library/react-native";
import { isShowingDate } from "@/lib/attendanceSession";

jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: any) => unknown) => sel({ session: { id: "profile-1" } }),
}));

type Read = { data: unknown; error?: unknown };
const mockGood = (): Record<"session" | "attendance" | "trials" | "makeups" | "notices", Read> => ({
  session: { data: null },
  attendance: { data: [] },
  trials: { data: [] },
  makeups: { data: [] },
  notices: { data: [] },
});
let mockReads = mockGood();
const mockLoadClass = jest.fn();
const mockLoadMyCoach = jest.fn();
jest.mock("../dao/markAttendance.repo", () => ({
  loadClass: (...a: unknown[]) => mockLoadClass(...a),
  loadMyCoach: (...a: unknown[]) => mockLoadMyCoach(...a),
  loadSession: async () => mockReads.session,
  loadAttendance: async () => mockReads.attendance,
  loadMakeupBookings: async () => mockReads.makeups,
  loadNotices: async () => mockReads.notices,
  loadMyRosterRow: async () => ({ data: null }),
  loadTrialBookings: async () => mockReads.trials,
}));
jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-09-05",
}));
const mockFloor = jest.fn();
jest.mock("../dao/markAttendance.rpc", () => ({
  fetchFloor: () => mockFloor(),
  isActiveClassShadow: async () => ({ data: false }),
  isMainOnSession: async () => true,
  sessionShadowCoaches: async () => ({ data: [] }),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useAttendanceLoad test reached the real supabase client");
});

import { useAttendanceLoad } from "./useAttendanceLoad";

const DATE = "2026-09-05";

beforeEach(() => {
  mockReads = mockGood();
  mockLoadClass.mockReset();
  mockLoadMyCoach.mockReset();
  mockFloor.mockReset();
  mockFloor.mockResolvedValue(null);
});

async function runLoad() {
  const { result } = renderHook(() => useAttendanceLoad("class-1", DATE));
  await act(async () => {
    await result.current.load();
  });
  return result.current;
}

describe("useAttendanceLoad — error paths", () => {
  it("a class that fails to load resolves the date and blocks", async () => {
    mockLoadClass.mockResolvedValue({ data: null });
    mockLoadMyCoach.mockResolvedValue({ data: { id: "coach-1" } });
    const hook = await runLoad();
    expect(hook.resolved).toEqual({ date: DATE, sessionId: null });
    expect(isShowingDate(hook.resolved, DATE)).toBe(true);
    expect(hook.blocked).toMatchObject({ ok: false, title: "That class could not be loaded" });
    expect(hook.loading).toBe(false);
  });

  it("no coach record is treated as my class", async () => {
    mockLoadClass.mockResolvedValue({
      data: { title: "Tadpoles", day_of_week: "saturday", coach_id: "someone-else", student_class_enrolments: [] },
    });
    mockLoadMyCoach.mockResolvedValue({ data: null });
    const hook = await runLoad();
    expect(hook.role).toBe("owner");
    expect(hook.blocked).toBeNull();
    expect(hook.loading).toBe(false);
  });
});

it("a late marking floor for the previous date does not block the date on screen", async () => {
  const floors: ((v: string | null) => void)[] = [];
  mockFloor.mockImplementation(() => new Promise((r) => floors.push(r)));
  mockLoadMyCoach.mockResolvedValue({ data: { id: "coach-1" } });
  mockLoadClass.mockResolvedValue({
    data: { title: "Tadpoles", day_of_week: "saturday", coach_id: "coach-1", student_class_enrolments: [] },
  });
  const { result, rerender } = renderHook(({ date }: { date: string }) => useAttendanceLoad("class-1", date), {
    initialProps: { date: "2026-09-04" },
  });
  await act(async () => void result.current.load());
  rerender({ date: DATE });
  await act(async () => void result.current.load());
  expect(floors).toHaveLength(2);
  await act(async () => floors[1](null));
  expect(result.current.blocked).toBeNull();
  await act(async () => floors[0](null));
  expect(result.current.blocked).toBeNull();
});

describe("useAttendanceLoad: a read that fails blocks marking, so saved marks can't be written over unseen", () => {
  const broken = { data: null, error: { message: "offline" } };
  const roster = {
    data: {
      title: "Tadpoles", day_of_week: "saturday", coach_id: "coach-1",
      student_class_enrolments: [
        { is_active: true, enrolled_at: "2026-01-01T00:00:00+08:00", unenrolled_at: null, students: { id: "s1", full_name: "Anna Tan" } },
      ],
    },
  };

  beforeEach(() => {
    mockLoadClass.mockResolvedValue(roster);
    mockLoadMyCoach.mockResolvedValue({ data: { id: "coach-1" } });
    mockReads.session = { data: { id: "sess-1", cancelled_at: null, cancellation_reason: null } };
  });

  it.each(["session", "attendance", "trials", "makeups"] as const)("%s", async (read) => {
    mockReads[read] = broken;
    const hook = await runLoad();
    expect(hook.blocked).toEqual({ ok: false, title: "This lesson could not be loaded", detail: "Check your connection and try again." });
    expect([hook.loading, hook.students]).toEqual([false, []]);
  });

  it("notices alone failing does not stop marking", async () => {
    mockReads.notices = broken;
    const hook = await runLoad();
    expect([hook.blocked, hook.noticesFailed, hook.students.length]).toEqual([null, true, 1]);
    expect(hook.attendance.s1.top).toBe("unmarked");
  });

  it("a notice fills in Absent on the screen, but the lesson still counts as never marked", async () => {
    mockReads.notices = { data: [{ id: "n1", student_id: "s1" }] };
    const hook = await runLoad();
    expect(hook.attendance.s1).toEqual({ top: "absent", sub: null });
    expect(hook.loadedStatuses.current).toEqual({ s1: null });
    expect([...hook.told]).toEqual([["s1", "n1"]]);
  });
});
