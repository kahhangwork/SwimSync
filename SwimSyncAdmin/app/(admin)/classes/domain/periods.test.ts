import { describe, expect, it } from "vitest";
import { nextChange, periodOn } from "./periods";

const periods = [
  { from: "2026-12-20", value: 40 },
  { from: "2000-01-01", value: 0 },
  { from: "2026-12-10", value: 0 },
];

describe("a class's price or coach over time", () => {
  it.each([["2026-12-09", 0], ["2026-12-19", 0], ["2026-12-20", 40], ["2027-01-05", 40]])("on %s it is %d", (date, value) => {
    expect(periodOn(periods, date)?.value).toBe(value);
  });

  it("has none before the first period", () => {
    expect(periodOn(periods, "1999-12-31")).toBeNull();
  });

  it("skips a period where the value stayed the same, and has no next change after the last", () => {
    expect(nextChange(periods, "2026-12-05")).toEqual({ from: "2026-12-20", value: 40 });
    expect(nextChange(periods, "2026-12-20")).toBeNull();
  });
});
