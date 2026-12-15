import { act, renderHook } from "@testing-library/react-native";

const mockLoadClass = jest.fn();
jest.mock("@/features/roster/dao/roster.repo", () => ({
  loadClass: (...a: unknown[]) => mockLoadClass(...a),
  loadPastSessions: async () => ({ data: [] }),
  loadUpcomingExtras: async () => ({ data: [] }),
  loadTrialBookings: async () => ({ data: [] }),
  loadMakeupBookings: async () => ({ data: [] }),
  loadGuestNames: async () => ({ data: [] }),
}));
jest.mock("@/features/roster/dao/roster.rpc", () => ({
  fetchMarkableFloor: async () => null,
}));
jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => "2026-09-05",
}));
jest.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useRosterData test reached the real supabase client");
});

import { useRosterData } from "./useRosterData";

beforeEach(() => {
  mockLoadClass.mockReset();
  mockLoadClass.mockResolvedValue({ data: null });
});

describe("useRosterData", () => {
  it("loadData keeps its identity across a rerender", () => {
    const { result, rerender } = renderHook(() => useRosterData("class-1"));
    const first = result.current.loadData;
    rerender({});
    expect(result.current.loadData).toBe(first);
  });

  it("an undefined id still runs one class query and ends loading", async () => {
    const { result } = renderHook(() => useRosterData(undefined as unknown as string));
    expect(result.current.loading).toBe(true);
    await act(async () => {
      await result.current.loadData();
    });
    expect(mockLoadClass).toHaveBeenCalledTimes(1);
    expect(mockLoadClass).toHaveBeenCalledWith(undefined);
    expect(result.current.loading).toBe(false);
  });
});
