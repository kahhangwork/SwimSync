import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ readChargeTerms: vi.fn(), setAbsenceCharging: vi.fn() }));
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: db.readChargeTerms }));
vi.mock("../dao/missedLessons.rpc", () => ({ setAbsenceCharging: db.setAbsenceCharging }));

import { check, deadlineText, missedLessonsExample, missedLessonSettings } from "./missedLessons";

const saved = (row: { id: number; enabled: boolean; notice_hours: number } | null) => db.readChargeTerms.mockResolvedValue({ data: row, error: null });
const on = { enabled: true, notice_hours: 6 };

beforeEach(() => {
  vi.clearAllMocks();
  db.setAbsenceCharging.mockResolvedValue({ data: 8, error: null, status: 200 });
});

describe("the example", () => {
  it.each([[1, "4:00 PM"], [4, "1:00 PM"], [17, "12:00 AM"], [18, "11:00 PM the day before"], [24, "5:00 PM the day before"], [48, "5:00 PM, 2 days before"], [168, "5:00 PM, 7 days before"]])(
    "%i hours before 5:00 PM is %s", (hours, text) => expect(deadlineText(hours)).toBe(text));

  it("says plainly that nobody pays while it is off", () => {
    expect(missedLessonsExample({ enabled: false, notice_hours: 4 })).toBe("Families don't pay for lessons they miss.");
    expect(missedLessonsExample({ enabled: true, notice_hours: 4 })).toBe("A 5:00 PM lesson needs notice by 1:00 PM, or the family pays for it.");
  });
});

it.each([null, 0, 169, 2.5, NaN])("refuses %s hours", (notice_hours) => expect(check({ enabled: true, notice_hours })).toMatch(/1 to 168/));

describe("saving", () => {
  it("starts off, with 4 hours, for a school that never set it", async () => {
    saved(null);
    expect((await missedLessonSettings.load("t1")).data).toEqual({ enabled: false, notice_hours: 4 });
    await missedLessonSettings.save("t1", on, { enabled: false, notice_hours: 4 });
    expect(db.setAbsenceCharging.mock.calls).toEqual([["t1", true, 6, null]]);
  });

  it("sends the row it was based on, so a later change is refused", async () => {
    saved({ id: 7, enabled: false, notice_hours: 4 });
    expect((await missedLessonSettings.save("t1", on, { enabled: false, notice_hours: 4 })).data).toEqual(on);
    expect(db.setAbsenceCharging.mock.calls).toEqual([["t1", true, 6, 7]]);
  });

  it("writes nothing when the saved value is no longer the one on the page", async () => {
    saved({ id: 9, enabled: true, notice_hours: 24 });
    expect((await missedLessonSettings.save("t1", on, { enabled: false, notice_hours: 4 })).error?.message).toMatch(/someone else/);
    expect(db.setAbsenceCharging).not.toHaveBeenCalled();
  });

  it("explains a change made in the same second", async () => {
    saved({ id: 7, enabled: false, notice_hours: 4 });
    db.setAbsenceCharging.mockResolvedValue({ data: null, error: { code: "AB001", message: "raw" }, status: 400 });
    expect((await missedLessonSettings.save("t1", on, { enabled: false, notice_hours: 4 })).error?.message).toMatch(/someone else/);
  });
});
