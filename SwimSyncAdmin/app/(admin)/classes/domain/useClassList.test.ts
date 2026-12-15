import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { repo } = vi.hoisted(() => ({
  repo: {
    loadClasses: vi.fn(),
    loadCoaches: vi.fn(() => Promise.resolve({ data: [], error: null })),
    loadShadowRates: vi.fn(() => Promise.resolve({ data: [], error: null })),
  },
}));
vi.mock("../dao/classes.repo", () => repo);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useClassList test reached the real supabase client");
});

import { useClassList } from "./useClassList";
import { ROW_LIMIT } from "../constants";

function rows(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`, coach_id: "k1", title: `Class ${i}`, day_of_week: "monday", start_time: "09:00:00",
    end_time: "10:00:00", location_id: "l1", price_per_lesson: 30, category_id: "cat1", capacity: null,
    colour: null, is_active: true, deactivated_at: null, coaches: null, locations: null,
    class_categories: null, student_class_enrolments: [],
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useClassList — the row cap is surfaced", () => {
  it("the cap is 1000, PostgREST's max_rows", () => {
    expect(ROW_LIMIT).toBe(1000);
  });

  it("a fetch that comes back with exactly 1000 rows is flagged capped", async () => {
    repo.loadClasses.mockImplementation(() => Promise.resolve({ data: rows(1000), error: null }));
    const { result } = renderHook(() => useClassList());
    await act(() => result.current.load());
    expect(result.current.classes).toHaveLength(1000);
    expect(result.current.capped).toBe(true);
  });

  it("a fetch with 999 rows is not capped", async () => {
    repo.loadClasses.mockImplementation(() => Promise.resolve({ data: rows(999), error: null }));
    const { result } = renderHook(() => useClassList());
    await act(() => result.current.load());
    expect(result.current.capped).toBe(false);
  });
});
