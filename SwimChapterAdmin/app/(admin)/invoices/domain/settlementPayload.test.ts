import { describe, expect, it } from "vitest";
import { settlementPayload } from "./settlementPayload";


const base = {
  tenantId: "t-1",
  studentId: "s-1",
  lessons: 2,
  earliest: "2026-07-01",
  settledThrough: "2026-07-15",
  recordedBy: "admin-1",
};

describe("settlementPayload", () => {
  it("paid_outside carries the amount and the method", () => {
    expect(
      settlementPayload({ ...base, kind: "paid_outside", amount: 60 })
    ).toEqual({
      tenant_id: "t-1",
      student_id: "s-1",
      expected_lessons: 2,
      expected_from: "2026-07-01",
      settled_through: "2026-07-15",
      kind: "paid_outside",
      amount: 60,
      method: "Outside SwimChapter",
      recorded_by: "admin-1",
    });
  });

  it("written_off strips amount AND method, even when an amount was passed", () => {
    const row = settlementPayload({ ...base, kind: "written_off", amount: 60 });
    expect(row.amount).toBeNull();
    expect(row.method).toBeNull();
    expect(row.kind).toBe("written_off");
  });

  it("settled_through passes through unchanged — the line's latest lesson, never today", () => {
    const row = settlementPayload({ ...base, kind: "written_off", amount: null });
    expect(row.settled_through).toBe("2026-07-15");
  });
});
