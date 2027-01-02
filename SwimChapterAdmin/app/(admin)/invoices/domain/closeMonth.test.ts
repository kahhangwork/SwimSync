import { expect, it } from "vitest";
import type { BillingMonthRow, BillingRun } from "@/lib/billingMonths";
import { dueNote, generateDisabled, splitMonths } from "./closeMonth";
import { countMarking, markingRange } from "./monthMarking";

const run = (over: Partial<BillingRun>) => ({ unclaimed_students: null, blocking: null, ...over }) as BillingRun;
const row = (month: string, state: BillingMonthRow["state"], recentRuns: BillingRun[] = []): BillingMonthRow =>
  ({ month, state, needsAttention: false, reason: null, period: null, recentRuns });
const child = { student_id: "s", student_name: "Mia", lessons: 1, earliest_session_date: "2026-08-01", latest_session_date: "2026-08-01" };
const email = (billingMonth: string) => ({ invoiceId: "i", billingMonth, reference: null, parentName: "P", claimedAt: "" });
const months = (rows: BillingMonthRow[]) => rows.map((r) => r.month);

it("Generate is off for a month that has not ended, or while a run is going, and for nothing else", () => {
  expect(generateDisabled("2026-12", "2026-11", false)).toBe(true);
  expect(generateDisabled("2026-11", "2026-11", true)).toBe(true);
  expect(generateDisabled("2026-11", "2026-11", false)).toBe(false);
  expect(generateDisabled("2026-12", "2026-12", false)).toBe(false);
  expect(generateDisabled("2025-01", "2026-12", false)).toBe(false);
});

it("folds away only closed months with nothing left to do", () => {
  const rows = [
    row("2026-11", "open", [run({ status: "incomplete_attendance", blocking: [{ class_id: "c", class_title: "T", session_date: "2026-11-02", unmarked_student_count: 1 }] })]),
    row("2026-10", "closed"),
    row("2026-09", "closed"),
    row("2026-08", "closed", [run({ unclaimed_students: [child] })]),
    row("2026-07", "package_funded"),
    row("2026-06", "not_billed"),
    row("2026-05", "not_run"),
    row("2026-04", "closed"),
  ];
  const { shown, past } = splitMonths(rows, [email("2026-10")], [{ ...child, billing_month: "2026-09" }]);
  expect(months(past)).toEqual(["2026-04"]);
  expect(months(shown)).toEqual(["2026-11", "2026-10", "2026-09", "2026-08", "2026-07", "2026-06", "2026-05"]);
});

it("says when payment is due, from the billing day for a month still running and from today for one that ended", () => {
  const base = { month: "2026-12", today: "2027-01-03", terms: { runDay: 7, paymentDays: 21 } };
  expect(dueNote({ ...base, ended: false })).toBe("Due by 28 Jan if you bill on 7 Jan");
  expect(dueNote({ ...base, ended: true })).toBe("Due by 24 Jan if you bill today");
  expect(dueNote({ ...base, ended: false, terms: null })).toBeNull();
});

it("counts the lessons of one month only, and never past today or before the marking window", () => {
  expect(markingRange("2026-12", "2026-11-01", "2026-12-23")).toEqual({ from: "2026-12-01", to: "2026-12-23" });
  expect(markingRange("2026-11", "2026-11-01", "2026-12-23")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
  expect(markingRange("2026-10", "2026-10-12", "2026-12-23")).toEqual({ from: "2026-10-12", to: "2026-10-31" });
  expect(markingRange("2026-09", "2026-11-01", "2026-12-23")).toBeNull();
  const lessons = (["complete", "holiday", "partial", "unmarked", "upcoming", "cancelled", "no-students"] as const).map((progress) => ({ progress }));
  expect(countMarking(lessons)).toEqual({ marked: 2, total: 4 });
  expect(countMarking([])).toEqual({ marked: 0, total: 0 });
});
