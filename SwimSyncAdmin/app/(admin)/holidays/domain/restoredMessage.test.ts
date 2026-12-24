import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { restoredMessage } from "./restoredMessage";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-24T17:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

const day = (restored: number, unsaved: number, invoiced: string[] = []) => ({ restored, unsaved, invoiced });

it.each([
  [day(5, 0), "Brought back 5 marks on Fri 25 Dec 2026."],
  [day(1, 0), "Brought back 1 mark on Fri 25 Dec 2026."],
  [day(4, 1), "Brought back 4 marks on Fri 25 Dec 2026. 1 attendance record had no saved mark, so enter that mark again."],
  [day(0, 3), "Restored the lessons on Fri 25 Dec 2026. 3 attendance records had no saved mark, so enter those marks again."],
  [day(0, 0), "The lessons on Fri 25 Dec 2026 are already restored."],
  [day(1, 0, ["Ben"]), "Brought back 1 mark on Fri 25 Dec 2026. No package can pay for Ben any more, so this day goes on an invoice instead."],
])("says what came back %#", (result, message) => {
  expect(restoredMessage("2026-12-25", result)).toBe(message);
});

it.each([
  [["Ann", "Ben"], "Ann and Ben"],
  [["Ann", "Ben", "Cat"], "Ann, Ben and Cat"],
  [["Ann", "Ben", "Cat", "Dan", "Eve"], "Ann, Ben, Cat and 2 more"],
])("names up to three children %#", (invoiced, names) => {
  expect(restoredMessage("2026-12-25", day(5, 0, invoiced))).toContain(`No package can pay for ${names} any more`);
});

it("does not ask for marks on a day that has not come yet", () => {
  expect(restoredMessage("2026-12-26", day(0, 3))).toBe("Restored the lessons on Sat 26 Dec 2026.");
});
