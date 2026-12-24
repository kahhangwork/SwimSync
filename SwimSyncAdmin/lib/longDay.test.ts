import { expect, it } from "vitest";
import { dayMatches, longDay, storedDayTerm } from "./longDay";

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

it.each([
  ["25 Dec", "-12-25"],
  ["Fri 25 Dec 2026", "2026-12-25"],
  ["Fri, 25 December 2026", "2026-12-25"],
  ["  25   dec  ", "-12-25"],
  ["25 Dec 20", "-12-25"],
  ["1 Jan", "-01-01"],
  ["Sun 6 Sept", "-09-06"],
  ["6 Sep", "-09-06"],
  ["Dec 2026", "2026-12-"],
])("turns %s into the stored date", (typed, stored) => {
  expect(storedDayTerm(typed)).toBe(stored);
});

it.each(["Christmas", "May Day", "Christmas 2026", "2026-12-25", "25", "Dec", "25 de", "25 Decc", "Day 25 Dec", "%_,", ""])(
  "leaves %s as typed", (typed) => {
    expect(storedDayTerm(typed)).toBe(typed);
  });
