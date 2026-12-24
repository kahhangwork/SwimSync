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
  fetchNotices: jest.fn(),
  fetchHolidays: jest.fn(),
};
const mockRpc = {
  fetchMarkableFloor: jest.fn(),
  fetchCoveredOutSessions: jest.fn(),
};
const mockSetLessonsToMark = jest.fn();
const mockStore = { session: { user: { id: "coach-user" } }, setLessonsToMark: (n: number) => mockSetLessonsToMark(n) };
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
    "fetchNotices",
    "fetchHolidays",
  ])
);
jest.mock("../dao/schedule.rpc", () => mockLazily(() => mockRpc, ["fetchMarkableFloor", "fetchCoveredOutSessions"]));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useScheduleLoad test reached the real supabase client");
});
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: unknown) => unknown) => sel(mockStore),
}));
jest.mock("./scheduleRows", () => ({
  buildSchedule: () => ({ lessons: [], backlogItems: [], probeIds: [] }),
  applyCoveredOut: () => ({ ownBacklog: [], weekCards: [] }),
}));

import { ROW_LIMIT } from "../constants";
import { useScheduleLoad } from "./useScheduleLoad";

const empty = { data: [], error: null };

beforeEach(() => {
  jest.clearAllMocks();
  mockRepo.fetchCoach.mockResolvedValue({ data: { id: "coach-1", tenant_id: "school-1" }, error: null });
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
  mockRepo.fetchNotices.mockResolvedValue(empty);
  mockRepo.fetchHolidays.mockResolvedValue(empty);
  mockRpc.fetchCoveredOutSessions.mockResolvedValue(new Set());
});

async function load(weekOffset: number, weekStart: string, weekEnd: string) {
  const { result } = renderHook(() =>
    useScheduleLoad({ weekOffset, todayDate: "2026-12-13", nowMins: 600, weekStart, weekEnd })
  );
  await act(async () => {
    await result.current.loadData();
  });
  return result;
}

describe("useScheduleLoad bounds every needs-marking feed to the UNION of backlog and week (§7.97)", () => {
  it("a future week still fetches trials and make-ups back to the backlog start", async () => {
    await load(1, "2026-12-14", "2026-12-20");
    const range = ["2026-11-01", "2026-12-20"];
    expect(mockRepo.fetchTrialBookings).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchMakeupBookings).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchWindowSessions).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchRosterRows).toHaveBeenCalledWith({ id: "coach-1", tenant_id: "school-1" }, ...range);
  });

  it("a past week still fetches trials and make-ups up to today", async () => {
    await load(-1, "2026-12-01", "2026-12-07");
    const range = ["2026-11-01", "2026-12-13"];
    expect(mockRepo.fetchTrialBookings).toHaveBeenCalledWith(["class-1"], ...range);
    expect(mockRepo.fetchMakeupBookings).toHaveBeenCalledWith(["class-1"], ...range);
  });

  it("asks for the holidays of the coach's own school only", async () => {
    await load(0, "2026-12-07", "2026-12-13");
    expect(mockRepo.fetchHolidays).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: "school-1" }), "2026-12-07", "2026-12-13");
  });

  it("an older marking floor widens the start to the floor", async () => {
    mockRpc.fetchMarkableFloor.mockResolvedValue("2026-09-01");
    await load(0, "2026-12-07", "2026-12-13");
    expect(mockRepo.fetchTrialBookings).toHaveBeenCalledWith(["class-1"], "2026-09-01", "2026-12-13");
    expect(mockRepo.fetchMakeupBookings).toHaveBeenCalledWith(["class-1"], "2026-09-01", "2026-12-13");
  });
});

describe("useScheduleLoad: a failed read is an error, never an empty day", () => {
  const broken = { data: null, error: { message: "offline" } };
  const week = [0, "2026-12-07", "2026-12-13"] as const;

  it.each([
    "fetchCoach",
    "fetchOwnedClasses",
    "fetchRosterRows",
    "fetchShadowAssignments",
    "fetchWindowSessions",
    "fetchTrialBookings",
    "fetchMakeupBookings",
  ] as const)("%s failing says so, and leaves the count of lessons to mark alone", async (name) => {
    mockRepo[name].mockResolvedValue(broken);
    const result = await load(...week);
    expect(result.current.failed).toBe(true);
    expect(result.current.loading).toBe(false);
    expect(mockSetLessonsToMark).not.toHaveBeenCalled();
  });

  it("a good load is not an error, and sets the count on the Today tab", async () => {
    const result = await load(...week);
    expect(result.current.failed).toBe(false);
    expect(mockSetLessonsToMark).toHaveBeenCalledWith(0);
  });

  it("an account with no coach record is empty, not an error", async () => {
    mockRepo.fetchCoach.mockResolvedValue({ data: null, error: { code: "PGRST116", message: "no rows" } });
    const result = await load(...week);
    expect([result.current.failed, result.current.weekLessons]).toEqual([false, []]);
  });
});

it("a list of parents' messages cut off at the limit is said to be missing, never taken as whole", async () => {
  const rows = (n: number) => ({ data: Array.from({ length: n }, () => ({ class_id: "c", student_id: "s", session_date: "2026-12-14" })), error: null });
  mockRepo.fetchNotices.mockResolvedValue(rows(ROW_LIMIT - 1));
  expect((await load(0, "2026-12-07", "2026-12-13")).current.notLoaded).toEqual([]);
  mockRepo.fetchNotices.mockResolvedValue(rows(ROW_LIMIT));
  expect((await load(0, "2026-12-07", "2026-12-13")).current.notLoaded).toEqual(["Messages from parents"]);
});
