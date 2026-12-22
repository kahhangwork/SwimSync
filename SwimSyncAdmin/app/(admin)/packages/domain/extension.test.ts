import { describe, expect, it } from "vitest";
import { addDays, daysBetween, planExtension } from "./extension";

describe("date arithmetic on YYYY-MM-DD strings", () => {
  it.each([
    ["2026-01-31", 1, "2026-02-01"],
    ["2026-12-31", 1, "2027-01-01"],
    ["2028-02-28", 1, "2028-02-29"],
    ["2028-02-29", 1, "2028-03-01"],
    ["2027-02-28", 1, "2027-03-01"],
    ["2028-02-29", 365, "2029-02-28"],
  ])("%s + %i = %s, and back", (from, days, to) => {
    expect(addDays(from, days)).toBe(to);
    expect(daysBetween(from, to)).toBe(days);
  });

  it("refuses a date that does not exist instead of rolling it over", () => {
    expect(addDays("2027-02-29", 1)).toBe("");
    expect(daysBetween("2027-02-01", "2027-02-30")).toBeNaN();
  });
});

describe("planExtension", () => {
  const END = "2026-12-31";
  it("weeks and an exact date reach the same plan", () => {
    expect(planExtension(END, "weeks", "2", "")).toEqual({ days: 14, end: "2027-01-14" });
    expect(planExtension(END, "date", "", "2027-01-14")).toEqual({ days: 14, end: "2027-01-14" });
  });

  it("allows 1 to 365 days after the current end and nothing outside it", () => {
    expect(planExtension(END, "date", "", "2027-01-01")).toEqual({ days: 1, end: "2027-01-01" });
    expect(planExtension(END, "date", "", "2027-12-31")).toEqual({ days: 365, end: "2027-12-31" });
    expect(planExtension(END, "date", "", END)).toEqual({ error: "The new end date must be after the current one." });
    expect(planExtension(END, "date", "", "2026-12-01")).toHaveProperty("error");
    expect(planExtension(END, "date", "", "2028-01-01")).toHaveProperty("error", expect.stringMatching(/365 days/));
    expect(planExtension(END, "date", "", "")).toEqual({ error: "Choose the new end date." });
  });

  it.each(["0", "-1", "1.5", "", "abc"])("refuses %j weeks", (weeks) => {
    expect(planExtension(END, "weeks", weeks, "")).toEqual({ error: "Enter a whole number of weeks above zero." });
  });

  it("caps weeks at 52 and refuses a package with no end date", () => {
    expect(planExtension(END, "weeks", "52", "")).toHaveProperty("days", 364);
    expect(planExtension(END, "weeks", "53", "")).toHaveProperty("error", expect.stringMatching(/52 weeks/));
    expect(planExtension(null, "weeks", "1", "")).toEqual({ error: "This package has no end date to extend." });
  });
});
