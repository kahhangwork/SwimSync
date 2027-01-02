import { act, renderHook } from "@testing-library/react-native";
import { isShowingDate } from "@/lib/attendanceSession";

jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: any) => unknown) => sel({ session: { id: "profile-1" } }),
}));

const mockLoadClass = jest.fn();
const mockLoadSession = jest.fn();
jest.mock("../dao/markAttendance.repo", () => ({
  loadClass: (...a: unknown[]) => mockLoadClass(...a),
  loadMyCoach: async () => ({ data: { id: "coach-1" } }),
  loadSession: (...a: unknown[]) => mockLoadSession(...a),
  loadAttendance: async () => ({ data: [] }),
  loadMakeupBookings: async () => ({ data: [] }),
  loadNotices: async () => ({ data: [] }),
  loadMyRosterRow: async () => ({ data: null }),
  loadTrialBookings: async () => ({ data: [] }),
}));

jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-09-05",
}));
jest.mock("../dao/markAttendance.rpc", () => ({
  fetchFloor: async () => null,
  isActiveClassShadow: async () => ({ data: false }),
  isMainOnSession: async () => true,
  sessionShadowCoaches: async () => ({ data: [] }),
}));

import { useAttendanceLoad } from "./useAttendanceLoad";

const DATE = "2026-09-05";

async function runCancelledLoad(title: string, reason: string | null) {
  mockLoadClass.mockResolvedValue({
    data: { title, day_of_week: 6, coach_id: "coach-1", student_class_enrolments: [] },
  });
  mockLoadSession.mockResolvedValue({
    data: { id: "sess-1", cancelled_at: "2026-09-01T02:00:00+00:00", cancellation_reason: reason },
  });
  let renders = 0;
  const { result } = renderHook(() => {
    renders += 1;
    return useAttendanceLoad("class-1", DATE);
  });
  expect(result.current.classTitle).toBe("");
  expect(result.current.resolved).toBeNull();
  expect(result.current.blocked).toBeNull();
  const load = result.current.load;
  expect(renders).toBe(1);
  await act(async () => {
    await load();
  });
  expect(result.current.loading).toBe(false);
  return result.current;
}

describe("useAttendanceLoad — an admin-cancelled lesson", () => {
  it("1. resolves the date, so the spinner gives way to the notice", async () => {
    const hook = await runCancelledLoad("Tadpoles", null);

    expect(hook.resolved).toEqual({ date: DATE, sessionId: "sess-1" });
    expect(isShowingDate(hook.resolved, DATE)).toBe(true);

    expect(hook.blocked).toMatchObject({ ok: false, title: "This lesson was cancelled" });
  });

  it("2. names the LOADED class, not the stale classTitle state", async () => {
    const hook = await runCancelledLoad("Tadpoles", "Pool closed");

    expect(hook.classTitle).toBe("Tadpoles");
    const blocked = hook.blocked as any;
    expect(blocked.detail).toContain("cancelled Tadpoles on Sat, 5 Sept 2026 — Pool closed.");
    expect(blocked.detail).not.toContain("this lesson on");
  });
});
