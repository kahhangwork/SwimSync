import { expect, it } from "vitest";
import { endAfter, LENGTH_HINT, lengthFrom, lengthProblem, minutesBetween } from "./classLength";

it.each([["09:00:00", "10:00:00", 60], ["09:15", "10:00", 45], ["23:00:00", "24:00:00", 60], ["10:00", "09:00", -60]])(
  "%s to %s is %d minutes", (start, end, minutes) => expect(minutesBetween(start, end)).toBe(minutes));

it.each([["09:00", 45, "09:45"], ["09:30:00", 90, "11:00"], ["23:00", 59, "23:59"], ["23:00", 60, "24:00"], ["23:00", 61, null], ["", 60, null]])(
  "%s and %d minutes ends at %s", (start, minutes, end) => expect(endAfter(start, minutes)).toBe(end));

it.each([["45", 45, null], [" 60 ", 60, null], ["", null, null], ["0", null, LENGTH_HINT], ["45.5", null, LENGTH_HINT], ["1440", null, LENGTH_HINT], ["1h", null, LENGTH_HINT]])(
  "typing %j as the length", (text, minutes, says) => {
    expect(lengthFrom(text)).toBe(minutes);
    expect(lengthProblem(text)).toBe(says);
  });
