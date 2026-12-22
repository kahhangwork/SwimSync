import { describe, it, expect } from "vitest";
import { rateFromLabel, ratesByCoach, toCoachRates } from "./coachRates";

const rate = (amount: string, from: string, role?: string) =>
  ({ amount, unit_minutes: 60, effective_from: from, ...(role ? { role } : {}) }) as any;

describe("toCoachRates", () => {
  it("⚠ the MAIN rate ignores a later-dated SHADOW rate; each takes its own latest", () => {
    const c = toCoachRates([
      rate("40", "2026-01-01", "main"),
      rate("45", "2026-06-01"),
      rate("20", "2026-08-01", "shadow"),
      rate("15", "2026-02-01", "shadow"),
    ], "2026-12-22");
    expect(c.rate).toEqual({ amount: 45, unit_minutes: 60, effective_from: "2026-06-01" });
    expect(c.shadowRate).toEqual({ amount: 20, unit_minutes: 60, effective_from: "2026-08-01" });
  });

  it("no rates is 'not on payroll' (null)", () => {
    expect(toCoachRates([], "2026-12-22")).toEqual({ rate: null, nextRates: [], shadowRate: null, nextShadowRates: [] });
  });

  it("a raise dated tomorrow is the next rate, and becomes the current one on its day; later raises stay listed in date order", () => {
    const rows = [rate("50", "2027-02-01"), rate("40", "2026-01-01"), rate("45", "2026-12-23"),
      rate("15", "2026-01-01", "shadow"), rate("18", "2026-12-23", "shadow")];
    const before = toCoachRates(rows, "2026-12-22");
    expect([before.rate?.amount, before.nextRates.map((r) => r.amount)]).toEqual([40, [45, 50]]);
    expect([before.shadowRate?.amount, before.nextShadowRates.map((r) => r.amount)]).toEqual([15, [18]]);
    const onTheDay = toCoachRates(rows, "2026-12-23");
    expect([onTheDay.rate?.amount, onTheDay.nextRates.map((r) => r.amount)]).toEqual([45, [50]]);
    expect([onTheDay.shadowRate?.amount, onTheDay.nextShadowRates]).toEqual([18, []]);
  });
});

it("ratesByCoach gives every coach an entry and never mixes two coaches", () => {
  const map = ratesByCoach(["a", "b"], [{ ...rate("30", "2026-01-01", "main"), id: "r", coach_id: "b" }]);
  expect(map.get("a")).toEqual([]);
  expect(map.get("b")?.map((r) => r.id)).toEqual(["r"]);
});

describe("rateFromLabel (display only — S9)", () => {
  it("a backfilled 2000-01-01 rate reads 'From the start', never as a date", () => {
    expect(rateFromLabel("2000-01-01")).toBe("From the start");
  });
  it("a real date reads in the One Date Style", () => {
    expect(rateFromLabel("2026-09-22")).toBe("22 Sept 2026");
  });
  it("no rate is a dash", () => {
    expect(rateFromLabel(undefined)).toBe("—");
  });
});
