import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

vi.mock("@/lib/lessonDates", async (original) => ({ ...(await original<object>()), todayInSg: () => "2026-12-23" }));

import { useTermChange, type TermSource } from "./useTermChange";

const PERIODS = [{ from: "2000-01-01", value: 30 }, { from: "2026-12-20", value: 40 }];
const read = vi.fn();
const save = vi.fn();
const onSaved = vi.fn();
const source = { read, save } as unknown as TermSource<number>;

async function opened() {
  const { result } = renderHook(() => useTermChange(source, onSaved));
  await act(() => result.current.open("c1"));
  return result;
}

beforeEach(() => {
  vi.resetAllMocks();
  read.mockResolvedValue({ data: PERIODS, error: null });
  save.mockResolvedValue({ data: null, error: null });
});

it("opens on today, with today's value and nothing after it", async () => {
  const r = await opened();
  expect(r.current).toMatchObject({ isOpen: true, from: "2026-12-23", was: { value: 40 }, next: null });
});

it("saves with the value it showed for the chosen day, then closes and says how far it reaches", async () => {
  save.mockResolvedValue({ data: "2026-12-19", error: null });
  const r = await opened();
  act(() => r.current.setFrom("2026-12-05"));
  expect(r.current).toMatchObject({ was: { value: 30 }, next: { from: "2026-12-20", value: 40 } });
  await act(() => r.current.submit(35));
  expect(save.mock.calls).toEqual([["c1", 35, "2026-12-05", 30, "2026-12-19"]]);
  expect(onSaved.mock.calls).toEqual([[{ value: 35, from: "2026-12-05", until: "2026-12-19" }]]);
  expect(r.current).toMatchObject({ isOpen: false, saved: { value: 35, from: "2026-12-05", until: "2026-12-19" }, today: { value: 40 } });
});

it("shows the new value at once when the change reaches today, and opens empty after a cancel", async () => {
  const r = await opened();
  await act(() => r.current.submit(35));
  expect(r.current.today?.value).toBe(35);
  await act(() => r.current.open("c1"));
  act(() => r.current.setTyped("55"));
  act(() => r.current.close());
  await act(() => r.current.open("c1"));
  expect(r.current).toMatchObject({ typed: "", saved: null, from: "2026-12-23" });
});

it("with nothing saved after it, says so", async () => {
  const r = await opened();
  await act(() => r.current.submit(35));
  expect(save.mock.calls).toEqual([["c1", 35, "2026-12-23", 40, "infinity"]]);
});

it("a refused save stays open, says why, and shows the value another admin just set", async () => {
  save.mockResolvedValue({ data: null, error: { message: "someone has changed this price" } });
  const r = await opened();
  read.mockResolvedValue({ data: [{ from: "2000-01-01", value: 50 }], error: null });
  await act(() => r.current.submit(35));
  expect(r.current).toMatchObject({ isOpen: true, saving: false, error: "someone has changed this price", was: { value: 50 }, saved: null });
  expect(onSaved).not.toHaveBeenCalled();
});

it("a lost connection while saving is shown, and the button comes back", async () => {
  save.mockRejectedValue(new Error("Failed to fetch"));
  const r = await opened();
  await act(() => r.current.submit(35));
  expect(r.current).toMatchObject({ isOpen: true, saving: false, error: "Failed to fetch" });
});

it.each([
  ["an error", () => read.mockResolvedValue({ data: null, error: { message: "no access" } }), "no access"],
  ["no history", () => read.mockResolvedValue({ data: [], error: null }), "Could not load this. Try again."],
  ["a lost connection", () => read.mockRejectedValue(new Error("Failed to fetch")), "Failed to fetch"],
])("%s while loading is shown and nothing can be saved", async (_, fail, message) => {
  fail();
  const r = await opened();
  expect(r.current).toMatchObject({ loading: false, error: message, was: null });
  await act(() => r.current.submit(35));
  expect(save).not.toHaveBeenCalled();
});

it.each(["c2", "c1"])("a slow answer from an earlier opening is dropped, then %s is opened", async (next) => {
  let answer = (_: unknown) => {};
  read.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  const { result: r } = renderHook(() => useTermChange(source, onSaved));
  let first = Promise.resolve();
  act(() => { first = r.current.open("c1"); });
  act(() => r.current.close());
  read.mockResolvedValue({ data: [{ from: "2000-01-01", value: 99 }], error: null });
  await act(() => r.current.open(next));
  await act(async () => { answer({ data: PERIODS, error: null }); await first; });
  expect(r.current.was?.value).toBe(99);
});

it("shows today's value and the coming change before anything is opened", async () => {
  read.mockResolvedValue({ data: [...PERIODS, { from: "2027-01-01", value: 55 }], error: null });
  const { result: r } = renderHook(() => useTermChange(source, onSaved, "c1"));
  await act(async () => {});
  expect(r.current).toMatchObject({ isOpen: false, today: { value: 40 }, coming: { from: "2027-01-01", value: 55 }, unchecked: false });
});

it.each([
  ["refused", () => read.mockResolvedValue({ data: null, error: { message: "no access" } })],
  ["lost", () => read.mockRejectedValue(new Error("Failed to fetch"))],
])("a first look that is %s is said, not shown as a value", async (_, fail) => {
  fail();
  const { result: r } = renderHook(() => useTermChange(source, onSaved, "c1"));
  await act(async () => {});
  expect(r.current).toMatchObject({ unchecked: true, today: null, error: null });
});

it("a slow first look never undoes a value saved meanwhile", async () => {
  let answer = (_: unknown) => {};
  read.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  const { result: r } = renderHook(() => useTermChange(source, onSaved, "c1"));
  await act(() => r.current.open("c1"));
  await act(() => r.current.submit(35));
  await act(async () => { answer({ data: PERIODS, error: null }); });
  expect(r.current.today?.value).toBe(35);
});
