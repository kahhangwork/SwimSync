import { describe, it, expect } from "vitest";
import { lineDetail, money, toCoachRow, toPayoutItems } from "./wageRows";
import type { LessonLine } from "./payoutItems";

describe("money", () => {
  it("puts a clawback's minus in front of the currency", () => {
    expect(money(-50)).toBe("−S$50.00");
    expect(money(12.5)).toBe("S$12.50");
    expect(money(0)).toBe("S$0.00");
  });
});

describe("toCoachRow", () => {
  it("names the coach, and a missing profile reads —", () => {
    expect(toCoachRow({ id: "c1", profiles: [{ full_name: "Coach A" }] })).toEqual({ id: "c1", name: "Coach A" });
    expect(toCoachRow({ id: "c2", profiles: null })).toEqual({ id: "c2", name: "—" });
  });
});

describe("toPayoutItems", () => {
  it("numbers the amount and keeps every field", () => {
    expect(toPayoutItems({ coach_payout_items: [{ id: "i", lesson_session_id: "l", class_title: "T",
      session_date: "2026-09-01", basis: "per_minute", minutes: 45, amount: "30.00",
      is_adjustment: false, original_period: null }] } as any)).toEqual([{ id: "i", lesson_session_id: "l",
      class_title: "T", session_date: "2026-09-01", basis: "per_minute", minutes: 45, amount: 30,
      is_adjustment: false, original_period: null }]);
    expect(toPayoutItems({} as any)).toEqual([]);
  });
});

describe("lineDetail", () => {
  const line = (items: any[], adjustedPeriods: string[] = []) =>
    ({ items, adjustedPeriods } as unknown as LessonLine);

  it("several items read as an entry count; one flat item as the class flat rate", () => {
    expect(lineDetail(line([{}, {}]))).toBe("2 entries");
    expect(lineDetail(line([{ basis: "flat", minutes: 45 }]))).toBe("class flat rate");
  });
  it("minutes when known; an adjustment with no minutes shows none", () => {
    expect(lineDetail(line([{ basis: "per_minute", minutes: 45 }]))).toBe("45 min");
    expect(lineDetail(line([{ basis: "per_minute", minutes: null }], ["2026-07"]))).toBe("correcting 2026-07");
  });
  it("joins minutes and corrected periods with a middle dot", () => {
    expect(lineDetail(line([{ basis: "per_minute", minutes: 30 }], ["2026-06", "2026-07"])))
      .toBe("30 min · correcting 2026-06, 2026-07");
  });
});
