import { act, renderHook } from "@testing-library/react-native";

const mockCoveredOut = jest.fn();
const mockNotices = jest.fn();
const mockStore = { session: { user: { id: "coach-user" } }, setLessonsToMark: () => undefined };
const ok = (data: unknown) => async () => ({ data, error: null });
jest.mock("../dao/schedule.repo", () => ({
  fetchCoach: ok({ id: "coach-1" }),
  fetchOwnedClasses: ok([{ id: "class-1", title: "Sat 9am", day_of_week: 6, start_time: "09:00", is_active: true }]),
  fetchRosterRows: ok([]),
  fetchCoveredClasses: ok([]),
  fetchShadowAssignments: ok([]),
  fetchShadowedClasses: ok([]),
  fetchWindowSessions: ok([]),
  fetchTrialBookings: ok([]),
  fetchMakeupBookings: ok([]),
  fetchNotices: () => mockNotices(),
  fetchHolidays: ok([]),
}));
jest.mock("../dao/schedule.rpc", () => ({
  fetchMarkableFloor: async () => null,
  fetchCoveredOutSessions: (...a: unknown[]) => mockCoveredOut(...a),
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useScheduleLoad test reached the real supabase client");
});
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: unknown) => unknown) => sel(mockStore),
}));
jest.mock("./scheduleRows", () => ({
  buildSchedule: () => ({ lessons: [], backlogItems: [], probeIds: ["sess21", "sess21", "sess22"] }),
  applyCoveredOut: () => ({ ownBacklog: [], weekCards: [] }),
}));

import { useScheduleLoad } from "./useScheduleLoad";

beforeEach(() => {
  mockCoveredOut.mockReset();
  mockCoveredOut.mockResolvedValue(new Set());
  mockNotices.mockResolvedValue({ data: [], error: null });
});

describe("useScheduleLoad probes the database with the raw probe list", () => {
  it("passes duplicate probe ids through undeduped", async () => {
    const { result } = renderHook(() =>
      useScheduleLoad({ weekOffset: 0, todayDate: "2026-12-13", nowMins: 600, weekStart: "2026-12-07", weekEnd: "2026-12-13" })
    );
    await act(async () => {
      await result.current.loadData();
    });
    expect(mockCoveredOut).toHaveBeenCalledTimes(1);
    expect(mockCoveredOut).toHaveBeenCalledWith(["sess21", "sess21", "sess22"]);
  });
});

describe("useScheduleLoad says what it could not load", () => {
  const load = async () => {
    const { result } = renderHook(() =>
      useScheduleLoad({ weekOffset: 0, todayDate: "2026-12-13", nowMins: 600, weekStart: "2026-12-07", weekEnd: "2026-12-13" })
    );
    await act(async () => {
      await result.current.loadData();
    });
    return result.current;
  };

  it("nothing when all is well", async () => {
    expect((await load()).notLoaded).toEqual([]);
  });

  it("parents' messages when that read fails, without losing the lessons", async () => {
    mockNotices.mockResolvedValue({ data: null, error: { message: "offline" } });
    const r = await load();
    expect(r.notLoaded).toEqual(["Messages from parents"]);
    expect(r.failed).toBe(false);
  });
});
