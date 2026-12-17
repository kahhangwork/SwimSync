import { act, renderHook } from "@testing-library/react-native";
import { isShowingDate } from "@/lib/attendanceSession";

jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: any) => unknown) => sel({ session: { id: "profile-1" } }),
}));

const mockLoadClass = jest.fn();
const mockLoadMyCoach = jest.fn();
jest.mock("../dao/markAttendance.repo", () => ({
  loadClass: (...a: unknown[]) => mockLoadClass(...a),
  loadMyCoach: (...a: unknown[]) => mockLoadMyCoach(...a),
  loadSession: async () => ({ data: null }),
  loadAttendance: async () => ({ data: [] }),
  loadMakeupBookings: async () => ({ data: [] }),
  loadMyRosterRow: async () => ({ data: null }),
  loadTrialBookings: async () => ({ data: [] }),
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
