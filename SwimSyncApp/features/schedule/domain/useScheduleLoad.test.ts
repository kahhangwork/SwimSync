import { act, renderHook } from "@testing-library/react-native";

const mockRepo = {
  fetchCoach: jest.fn(),
  fetchOwnedClasses: jest.fn(),
  fetchRosterRows: jest.fn(),
  fetchCoveredClasses: jest.fn(),
  fetchShadowAssignments: jest.fn(),
  fetchShadowedClasses: jest.fn(),
  fetchWindowSessions: jest.fn(),
  fetchTrialBookings: jest.fn(),
  fetchMakeupBookings: jest.fn(),
};
const mockRpc = {
  fetchMarkableFloor: jest.fn(),
  fetchCoveredOutSessions: jest.fn(),
};
function mockLazily(target: () => Record<string, jest.Mock>, names: string[]) {
  return Object.fromEntries(names.map((n) => [n, (...a: unknown[]) => target()[n](...a)]));
}
jest.mock("../dao/schedule.repo", () =>
  mockLazily(() => mockRepo, [
    "fetchCoach",
    "fetchOwnedClasses",
    "fetchRosterRows",
    "fetchCoveredClasses",
    "fetchShadowAssignments",
    "fetchShadowedClasses",
    "fetchWindowSessions",
    "fetchTrialBookings",
    "fetchMakeupBookings",
  ])
);
jest.mock("../dao/schedule.rpc", () => mockLazily(() => mockRpc, ["fetchMarkableFloor", "fetchCoveredOutSessions"]));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useScheduleLoad test reached the real supabase client");
});
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: { session: { user: { id: string } } }) => unknown) =>
    sel({ session: { user: { id: "coach-user" } } }),
}));
jest.mock("./scheduleRows", () => ({
  buildSchedule: () => ({ lessons: [], backlogItems: [], probeIds: [] }),
  applyCoveredOut: () => ({ ownBacklog: [], weekCards: [] }),
}));

import { useScheduleLoad } from "./useScheduleLoad";

const empty = { data: [], error: null };

beforeEach(() => {
  jest.clearAllMocks();
  mockRepo.fetchCoach.mockResolvedValue({ data: { id: "coach-1" }, error: null });
  mockRpc.fetchMarkableFloor.mockResolvedValue(null);
  mockRepo.fetchOwnedClasses.mockResolvedValue({
    data: [{ id: "class-1", title: "Sat 9am", day_of_week: 6, start_time: "09:00", is_active: true }],
    error: null,
  });
  mockRepo.fetchRosterRows.mockResolvedValue(empty);
  mockRepo.fetchCoveredClasses.mockResolvedValue(empty);
  mockRepo.fetchShadowAssignments.mockResolvedValue(empty);
  mockRepo.fetchShadowedClasses.mockResolvedValue(empty);
  mockRepo.fetchWindowSessions.mockResolvedValue(empty);
  mockRepo.fetchTrialBookings.mockResolvedValue(empty);
  mockRepo.fetchMakeupBookings.mockResolvedValue(empty);
  mockRpc.fetchCoveredOutSessions.mockResolvedValue(new Set());
});

async function load(weekOffset: number, weekStart: string, weekEnd: string) {
  const { result } = renderHook(() =>
    useScheduleLoad({ weekOffset, todayDate: "2026-12-13", nowMins: 600, weekStart, weekEnd })
  );
  await act(async () => {
    await result.current.loadData();
  });
}

describe("useScheduleLoad bounds every needs-marking feed to the UNION of backlog and week (§7.97)", () => {
  it("a future week still fetches trials and make-ups back to the backlog start", async () => {
    await load(1, "2026-12-14", "2026-12-20");
    const range = ["2026-11-01", "2026-12-20"];
    expect(mockRepo.fetchTrialBookings).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchMakeupBookings).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchWindowSessions).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchRosterRows).toHaveBeenCalledWith({ id: "coach-1" }, ...range);
  });

  it("a past week still fetches trials and make-ups up to today", async () => {
    await load(-1, "2026-12-01", "2026-12-07");
    const range = ["2026-11-01", "2026-12-13"];
    expect(mockRepo.fetchTrialBookings).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchMakeupBookings).toHaveBeenCalledWith(["class-1"], ...range);
  });

  it("an older marking floor widens the start to the floor", async () => {
    mockRpc.fetchMarkableFloor.mockResolvedValue("2026-09-01");
    await load(0, "2026-12-07", "2026-12-13");
    expect(mockRepo.fetchTrialBookings).toHaveBeenCalledWith(["class-1"], "2026-09-01", "2026-12-13");
    expect(mockRepo.fetchMakeupBookings).toHaveBeenCalledWith(["class-1"], "2026-09-01", "2026-12-13");
  });
});
