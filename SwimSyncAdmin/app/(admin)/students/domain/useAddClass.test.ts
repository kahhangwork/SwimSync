import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: { fetchActiveClasses: vi.fn(() => Promise.resolve([{ id: "c1", title: "Mon 9am", day_of_week: "monday", start_time: "09:00:00" }])) },
  rpc: {
    fetchStartBounds: vi.fn(),
    setEnrolmentStart: vi.fn(() => Promise.resolve({ data: {}, error: null })),
  },
}));
vi.mock("../dao/students.repo", () => repo);
vi.mock("@/lib/enrolmentStart.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useAddClass test reached the real supabase client");
});

import { useAddClass } from "./useAddClass";
import { todayInSg, dayOfWeekOf } from "@/lib/lessonDates";

const today = todayInSg();
const back = (days: number) => {
  const d = new Date(`${today}T12:00:00+08:00`);
  d.setUTCDate(d.getUTCDate() - days);
  return todayInSg(d);
};
const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
const student = { id: "s1", full_name: "Kai", classes: [] } as any;

async function setup() {
  rpc.fetchStartBounds.mockImplementation(() =>
    Promise.resolve({
      data: { floor: back(120), today, last_sealed_month: null, day_of_week: dayOfWeekOf(today) },
      error: null,
    })
  );
  const reload = vi.fn(() => Promise.resolve());
  const h = renderHook(() => useAddClass(reload));
  act(() => h.result.current.openAddClass(student));
  act(() => h.result.current.setAddClassChoice("c1"));
  await settle();
  return h;
}

describe("useAddClass", () => {
  it("adds with mode 'add' and today as null", async () => {
    const { result } = await setup();
    const n = rpc.setEnrolmentStart.mock.calls.length;
    await act(() => result.current.handleAddClass());
    expect(rpc.setEnrolmentStart.mock.calls.slice(n)).toEqual([["s1", "c1", null, "add"]]);
  });

  it("RISK 1: an earlier unbilled month → first press sends nothing, second sends the date", async () => {
    const { result } = await setup();
    const earlier = back(42);
    act(() => result.current.start.setValue(earlier));
    const n = rpc.setEnrolmentStart.mock.calls.length;
    await act(() => result.current.handleAddClass());
    expect(rpc.setEnrolmentStart.mock.calls.length).toBe(n);
    expect(result.current.start.confirmPending).toBe(true);
    await act(() => result.current.handleAddClass());
    expect(rpc.setEnrolmentStart.mock.calls.slice(n)).toEqual([["s1", "c1", earlier, "add"]]);
  });
});

it("labels repeated titles and refuses an identical class", async () => {
  const twin = { title: "Squad", day_of_week: "friday", start_time: "09:00:00" };
  repo.fetchActiveClasses.mockResolvedValueOnce([
    { id: "c1", ...twin }, { id: "c2", ...twin }, { id: "c3", ...twin, day_of_week: "monday" },
  ]);
  const { result } = await setup();
  expect(result.current.classOptions.map(c => [c.id, c.label, c.ambiguous])).toEqual([
    ["c3", "Squad · Mon 9:00 AM", false], ["c1", "Squad · Fri 9:00 AM", true], ["c2", "Squad · Fri 9:00 AM", true],
  ]);
  const n = rpc.setEnrolmentStart.mock.calls.length;
  await act(async () => result.current.handleAddClass());
  expect(rpc.setEnrolmentStart.mock.calls.length).toBe(n);
  expect(result.current.addClassError).toMatch(/identical/);
});

it("shows a failed class read and clears it on the next open", async () => {
  repo.fetchActiveClasses.mockRejectedValueOnce(new Error("offline"));
  const { result } = await setup();
  expect(result.current.classOptions).toEqual([]);
  expect(result.current.classLoadError).toMatch(/could not load/i);
  const n = rpc.setEnrolmentStart.mock.calls.length;
  await act(async () => result.current.handleAddClass());
  expect(rpc.setEnrolmentStart.mock.calls.length).toBe(n);
  act(() => result.current.openAddClass(student));
  await settle();
  expect(result.current.classLoadError).toBeNull();
  expect(result.current.classOptions.map(c => c.id)).toEqual(["c1"]);
});

it("offers no class from the previous list while a refresh is pending", async () => {
  const { result } = await setup();
  expect(result.current.classOptions).toHaveLength(1);
  repo.fetchActiveClasses.mockImplementationOnce(() => new Promise<never>(() => {}));
  act(() => result.current.openAddClass(student));
  await settle();
  expect(result.current.classOptions).toEqual([]);
  expect(result.current.classesLoading).toBe(true);
});
