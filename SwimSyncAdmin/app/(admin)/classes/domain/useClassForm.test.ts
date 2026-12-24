import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { repo } = vi.hoisted(() => ({
  repo: {
    loadCategories: vi.fn(() => Promise.resolve({ data: [], error: null })),
    loadLocations: vi.fn(() =>
      Promise.resolve({ data: [{ id: "l1", name: "Pool A", address: "1 Road", archived_at: null }], error: null })
    ),
    countLessons: vi.fn(() => Promise.resolve({ count: 0, error: null })),
    insertClass: vi.fn(() => Promise.resolve({ data: null, error: null })),
    updateClassDetails: vi.fn((): Promise<{ data: { id: string }[] | null; error: { message: string } | null }> =>
      Promise.resolve({ data: [{ id: "c1" }], error: null })),
  },
}));
vi.mock("../dao/classes.repo", () => repo);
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

describe("useClassForm", () => {
  it.each([true, false])("an edit saves the class details and never a price or coach (sets prices: %s)", async (setsPrice) => {
    const load = vi.fn();
    const { result } = renderHook(() => useClassForm(load, setsPrice));
    await act(() => result.current.loadLocations());
    act(() => result.current.openEdit(setsPrice ? cls : { ...cls, price_per_lesson: null }));
    await act(() => Promise.resolve());
    act(() => result.current.setTitle("Mon Squad AM"));
    await act(() => result.current.handleSubmit());
    expect(result.current.saveError).toBeNull();
    expect(repo.updateClassDetails.mock.calls).toStrictEqual([["c1", {
      title: "Mon Squad AM", day_of_week: "monday",
      location_id: "l1", category_id: "cat1", capacity: 6, colour: null,
    }, null]]);
    expect(repo.insertClass).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.showModal).toBe(false);
  });

  it.each([
    ["as the class was opened", null, "10:15", "10:00:00"],
    ["after its length was changed in the same window", 45, "10:00", "09:45"],
  ])("a new start time keeps the length %s, and is saved only over the times it saw", async (_, length, end, seenEnd) => {
    const { result } = renderHook(() => useClassForm(vi.fn(), true));
    act(() => result.current.openEdit(cls));
    if (length) act(() => result.current.setMinutes(length));
    act(() => result.current.setStartTime("09:15"));
    expect(result.current.endTime).toBe(end);
    await act(() => result.current.handleSubmit());
    expect(repo.updateClassDetails.mock.calls.map((c) => (c as unknown[])[2])).toStrictEqual([
      { to: { start_time: "09:15", end_time: end }, seen: { start_time: "09:00:00", end_time: seenEnd } },
    ]);
  });

  it("a start time that would run the class past midnight is refused", async () => {
    const { result } = renderHook(() => useClassForm(vi.fn(), true));
    act(() => result.current.openEdit(cls));
    act(() => result.current.setStartTime("23:30"));
    await act(() => result.current.handleSubmit());
    expect(result.current.saveError).toBe("The class must end before midnight.");
    expect(repo.updateClassDetails).not.toHaveBeenCalled();
  });

  it.each([
    ["refused", { data: null, error: { message: "the day is locked" } }, "the day is locked"],
    ["matched no class", { data: [], error: null }, "Nothing was saved. Refresh the page and try again."],
  ])("an edit the database %s stays open and says so", async (_, answer, message) => {
    repo.updateClassDetails.mockResolvedValueOnce(answer);
    const { result } = renderHook(() => useClassForm(vi.fn(), true));
    act(() => result.current.openEdit(cls));
    await act(() => result.current.handleSubmit());
    expect(result.current).toMatchObject({ saveError: message, showModal: true, saving: false });
  });

  it.each([
    [true, "", "10:00", "Please fill in all fields.", null],
    [true, "0", "10:00", "Enter a price above S$0, in dollars and cents, such as 30.50.", null],
    [true, "32.5", "", "Please fill in all fields.", null],
    [true, "32.5", "09:00", "The end time must be after the start time.", null],
    [true, "32.5", "10:00", null, 32.5],
    [false, "", "10:00", null, 0],
  ])("a new class: sets prices %s, price typed %j, ends %j", async (setsPrice, typed, end, error, price) => {
      const { result } = renderHook(() => useClassForm(vi.fn(), setsPrice));
      await act(() => result.current.loadLocations());
      act(() => {
        result.current.openNew();
        result.current.setTitle("New");
        result.current.setCoachId("k1");
        result.current.setDay("monday");
        result.current.setStartTime("09:00");
        result.current.setEndTime(end);
        result.current.setLocationId("l1");
        result.current.setCategoryId("cat1");
        result.current.setRate(typed);
      });
      await act(() => result.current.handleSubmit());
      expect(result.current.saveError).toBe(error);
      expect(repo.insertClass).toHaveBeenCalledTimes(price === null ? 0 : 1);
      if (price !== null) expect((repo.insertClass.mock.calls[0] as unknown[])[0]).toMatchObject({ coach_id: "k1", price_per_lesson: price, start_time: "09:00", end_time: "10:00" });
    });
});
