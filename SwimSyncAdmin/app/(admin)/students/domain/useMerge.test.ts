import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useMerge } from "./useMerge";
import { findDuplicatePairs } from "./duplicateStudents";

let call = vi.fn();
vi.mock("../dao/students.rpc", () => ({ studentMergeContact: (...args: unknown[]) => call(...args) }));
const pair = findDuplicatePairs(["a", "b"].map((id) => ({
  id, full_name: "Test Student", lessons: 0, parentId: "p", date_of_birth: null, isActive: true,
})))[0];
const review = (phone: string | null) => ({
  data: [{ review_version: "v1", inherited_phone: phone }], error: null,
});
let reload = vi.fn(async () => {});
beforeEach(() => {
  call = vi.fn();
  reload = vi.fn(async () => {});
});

it.each(["964", "91234567", "+6518001234567", "+6512345678", ""])("pauses for %s and saves only a correction", async (raw) => {
  call.mockResolvedValueOnce(review(raw)).mockResolvedValueOnce({ error: null });
  const { result } = renderHook(() => useMerge([], reload));
  await act(() => result.current.review(pair));
  expect(result.current.repair).toBe(true);
  await act(() => result.current.submit("merge"));
  expect(call).toHaveBeenCalledTimes(1);
  act(() => result.current.setPhone("91234567"));
  await act(() => result.current.submit("correct"));
  expect(call).toHaveBeenLastCalledWith("a", "b", "correct", "v1", "+6591234567");
  expect(result.current.merging).toBeNull();
  expect(reload).toHaveBeenCalledOnce();
  expect(call).toHaveBeenCalledTimes(2);
});

it("requires clear confirmation and invalidates stale review", async () => {
  call.mockResolvedValueOnce(review("964")).mockResolvedValueOnce({ error: { code: "PM002", message: "Stale" } });
  const { result } = renderHook(() => useMerge([], reload));
  await act(() => result.current.review(pair));
  await act(() => result.current.submit("clear"));
  expect(call).toHaveBeenCalledTimes(1);
  act(() => result.current.setConfirmClear(true));
  await act(() => result.current.submit("clear"));
  expect(call).toHaveBeenLastCalledWith("a", "b", "clear", "v1", "");
  expect(result.current.mergeError).toBe("Stale");
  expect(result.current.ready).toBe(false);
  expect(reload).not.toHaveBeenCalled();
});

it("uses the reviewed version when no repair is needed", async () => {
  call.mockResolvedValueOnce(review(null)).mockResolvedValueOnce({ error: null });
  const { result } = renderHook(() => useMerge([], reload));
  await act(() => result.current.review(pair));
  await act(() => result.current.submit("merge"));
  expect(call).toHaveBeenLastCalledWith("a", "b", "merge", "v1", "");
  expect(reload).toHaveBeenCalledOnce();
});

it("ignores a late review after closing the dialog", async () => {
  let resolve!: (v: ReturnType<typeof review>) => void;
  call.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const { result } = renderHook(() => useMerge([], reload));
  let pending!: Promise<void>;
  act(() => { pending = result.current.review(pair); });
  await act(() => result.current.close());
  await act(async () => { resolve(review("964")); await pending; });
  expect(result.current.merging).toBeNull();
  expect(result.current.ready).toBe(false);
  expect(result.current.phone).toBe("");
});

it("distinguishes an in-flight merge from the list refresh and prevents double submission", async () => {
  let finish!: () => void;
  const refreshing = new Promise<void>((done) => { finish = done; });
  call.mockResolvedValueOnce(review(null)).mockResolvedValueOnce({ error: null });
  const { result } = renderHook(() => useMerge([], () => refreshing));
  await act(() => result.current.review(pair));
  let pending!: Promise<void>;
  await act(async () => {
    pending = result.current.submit("merge");
    await result.current.submit("merge");
  });
  expect(result.current.progress).toBe("Merged. Refreshing students…");
  expect(call).toHaveBeenCalledTimes(2);
  await act(async () => { finish(); await pending; });
  expect(result.current.progress).toBeNull();
  expect(result.current.merging).toBeNull();
});
