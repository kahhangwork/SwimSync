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

it("useRosterData: a late answer for the previous class is ignored", async () => {
  const answers: Record<string, (v: unknown) => void> = {};
  mockLoadClass.mockImplementation((id: string) => new Promise((r) => { answers[id] = r; }));
  const { result, rerender } = renderHook(({ id }: { id: string }) => useRosterData(id), { initialProps: { id: "A" } });
  act(() => void result.current.loadData());
  rerender({ id: "B" });
  act(() => void result.current.loadData());
  const row = (title: string) => ({ data: { title, day_of_week: "saturday", student_class_enrolments: [] } });
  await act(async () => answers.B(row("Class B")));
  await act(async () => answers.A(row("Class A")));
  expect(result.current.classInfo?.title).toBe("Class B");
  expect(result.current.loading).toBe(false);
});
