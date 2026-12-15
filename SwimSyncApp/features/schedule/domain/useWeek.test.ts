import { renderHook } from "@testing-library/react-native";

const mockToday = jest.fn();
const mockNowMins = jest.fn();
jest.mock("@/lib/lessonDates", () => ({
  ...jest.requireActual("@/lib/lessonDates"),
  todayInSg: () => mockToday(),
}));
jest.mock("@/lib/timeOfDay", () => ({
  ...jest.requireActual("@/lib/timeOfDay"),
  nowMinutesInSg: () => mockNowMins(),
}));

import { useWeek } from "./useWeek";

describe("useWeek re-reads the clock on every render", () => {
  it("a Sunday-to-Monday rollover moves today and this week", () => {
    mockToday.mockReturnValue("2026-12-13");
    mockNowMins.mockReturnValue(23 * 60 + 59);
    const { result, rerender } = renderHook(() => useWeek());
    expect(result.current.todayDate).toBe("2026-12-13");
    expect(result.current.weekStart).toBe("2026-12-07");
    expect(result.current.showsTodaySection).toBe(true);

    mockToday.mockReturnValue("2026-12-14");
    mockNowMins.mockReturnValue(1);
    rerender({});
    expect(result.current.todayDate).toBe("2026-12-14");
    expect(result.current.nowMins).toBe(1);
    expect(result.current.weekStart).toBe("2026-12-14");
    expect(result.current.weekEnd).toBe("2026-12-20");
    expect(result.current.weekOffset).toBe(0);
  });
});
