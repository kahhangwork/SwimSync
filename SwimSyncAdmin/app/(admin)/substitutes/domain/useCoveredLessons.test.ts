import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useCoveredLessons } from "./useCoveredLessons";

vi.mock("../dao/substitutes.repo", () => ({
  loadCoveredSessions: async (start: string) => ({
    data: [{
      id: start, class_id: "c1", session_date: start, cancelled_at: null,
      classes: { title: "Lane", colour: null, day_of_week: "monday" }, session_coaches: { coach_id: "sub" },
    }],
    error: null,
  }),
  loadCoachTerms: async () => ({ data: [], error: null }),
}));

const COACHES = [{ id: "sub", name: "Sam" }];

it("no render, not even the first after a change, pairs a month with another month's lessons", async () => {
  const renders: { month: string; shown: boolean; dates: string[]; loading: boolean }[] = [];
  const { rerender } = renderHook(({ month, shown }) => {
    const { lessons, loading } = useCoveredLessons(shown, month, COACHES);
    renders.push({ month, shown, dates: lessons.map(l => l.session_date), loading });
  }, { initialProps: { month: "2026-08", shown: true } });
  const last = () => renders[renders.length - 1];
  await waitFor(() => expect(last().dates).toEqual(["2026-08-01"]));
  rerender({ month: "2026-09", shown: true });
  await waitFor(() => expect(last().dates).toEqual(["2026-09-01"]));
  rerender({ month: "2026-09", shown: false });
  expect(renders.filter(r => r.dates.some(d => !r.shown || !d.startsWith(r.month)))).toEqual([]);
  expect(renders.filter(r => r.shown && !r.dates.length).every(r => r.loading)).toBe(true);
});
