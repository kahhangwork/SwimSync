import { expect, it } from "vitest";
import { dayMatches, longDay } from "./longDay";

it("writes the day, date and year without a comma", () => {
  expect(longDay("2026-12-25")).toBe("Fri 25 Dec 2026");
  expect(longDay("2026-09-06")).toBe("Sun 6 Sept 2026");
});

it("finds a day by the text on screen, and a bare number never matches the year", () => {
  expect(dayMatches("2026-12-26", "sat 26 dec 2026")).toBe(true);
  expect(dayMatches("2026-12-26", "26 dec")).toBe(true);
  expect(dayMatches("2026-12-26", "sat 26 dec")).toBe(true);
  expect(dayMatches("2026-12-26", "sat, 26 dec")).toBe(true);
  expect(dayMatches("2026-12-26", "20")).toBe(false);
});
