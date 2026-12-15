import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: {
    loadCategories: vi.fn(() => Promise.resolve({ data: [], error: null })),
    loadLocations: vi.fn(() =>
      Promise.resolve({ data: [{ id: "l1", name: "Pool A", address: "1 Road", archived_at: null }], error: null })
    ),
    countLessons: vi.fn(() => Promise.resolve({ count: 0, error: null })),
    insertClass: vi.fn(() => Promise.resolve({ data: null, error: null })),
    updateClassMeta: vi.fn(() => Promise.resolve({ data: null, error: null })),
  },
  rpc: {
    setClassTerms: vi.fn(() => Promise.resolve({ data: null, error: null })),
  },
}));
vi.mock("../dao/classes.repo", () => repo);
vi.mock("../dao/classes.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useClassForm test reached the real supabase client");
});

import { useClassForm } from "./useClassForm";
import type { ClassRow } from "../types";

const cls = {
  id: "c1", title: "Mon Squad", coach_id: "k1", coach_name: "Ann", day_of_week: "monday",
  start_time: "09:00:00", end_time: "10:00:00", location_name: "Pool A", location_id: "l1",
  price_per_lesson: 30, category_id: "cat1", capacity: 6, category_default_capacity: null,
  colour: null, student_count: 0, is_active: true, deactivated_at: null,
} as unknown as ClassRow;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useClassForm — an edit moves price and coach only through set_class_terms", () => {
  it("editing price and coach sends set_class_terms with all 12 keys, and the plain UPDATE carries only category, capacity and colour", async () => {
    const load = vi.fn(() => Promise.resolve());
    const { result } = renderHook(() => useClassForm(load));
    await act(() => result.current.loadLocations());
    act(() => result.current.openEdit(cls));
    await act(() => Promise.resolve());
    act(() => result.current.setRate("35"));
    act(() => result.current.setCoachId("k2"));
    await act(() => result.current.handleSubmit());
    expect(result.current.saveError).toBeNull();
    expect(rpc.setClassTerms).toHaveBeenCalledTimes(1);
    const terms = (rpc.setClassTerms.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    expect(Object.keys(terms).sort()).toEqual([
      "p_class_id", "p_coach_id", "p_correct_in_place", "p_day_of_week", "p_effective_from", "p_end_time",
      "p_location_address", "p_location_id", "p_location_name", "p_price_per_lesson", "p_start_time", "p_title",
    ]);
    expect(terms).toMatchObject({ p_class_id: "c1", p_price_per_lesson: 35, p_coach_id: "k2", p_correct_in_place: false });
    expect(terms.p_effective_from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(repo.insertClass).not.toHaveBeenCalled();
    expect(repo.updateClassMeta).toHaveBeenCalledTimes(1);
    const [id, meta] = repo.updateClassMeta.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(id).toBe("c1");
    expect(meta).toStrictEqual({ category_id: "cat1", capacity: 6, colour: null });
  });
});
