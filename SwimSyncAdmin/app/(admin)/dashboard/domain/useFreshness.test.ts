import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { REFRESH_MS, useFreshness } from "./useFreshness";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("refreshes every few minutes and on coming back to the tab, and stays quiet while hidden", () => {
  const visible = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const { result } = renderHook(() => useFreshness());
  act(() => void vi.advanceTimersByTime(REFRESH_MS));
  expect(result.current).toBe(1);
  visible.mockReturnValue("hidden");
  act(() => void vi.advanceTimersByTime(REFRESH_MS * 3));
  expect(result.current).toBe(1);
  visible.mockReturnValue("visible");
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current).toBe(2);
});
