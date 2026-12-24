import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restoredMessage } from "./restoredMessage";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-24T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

it.each([
  [5, 5, "Brought back 5 marks on Fri 25 Dec 2026."],
  [1, 1, "Brought back 1 mark on Fri 25 Dec 2026."],
  [4, 5, "Brought back 4 marks on Fri 25 Dec 2026. 1 attendance record had no saved mark, so enter that mark again."],
  [0, 3, "Restored the lessons on Fri 25 Dec 2026. 3 attendance records had no saved mark, so enter those marks again."],
  [3, 2, "Brought back 3 marks on Fri 25 Dec 2026."],
])("brought back %i of %i", (restored, voided, message) => {
  expect(restoredMessage("2026-12-25", restored, voided)).toBe(message);
});

it("does not ask for marks on a day that has not come yet", () => {
  expect(restoredMessage("2026-12-26", 0, 3)).toBe("Restored the lessons on Sat 26 Dec 2026.");
});
