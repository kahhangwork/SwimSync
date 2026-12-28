import { describe, expect, it } from "vitest";
import { readReview } from "./lessonReview";

const lesson = {
  kind: "lesson", family: "Family One", child: "Ava", title: "Group", session_date: "2026-09-08",
  start_time: "09:00:00", disposition: "invoice", status: "present", amount: 35, issued_credit: 0, waived: false, package: null,
};
const preview = {
  proof: "a".repeat(64), recorded_by: ["Coach One"], confirmed: false, package_id: null,
  changes: [
    { before: lesson, after: { ...lesson, disposition: "funded", amount: 0, package: "aaaa-bbbb" } },
    { before: { ...lesson, child: "Ben", disposition: "funded", amount: 0, package: "aaaa-bbbb" }, after: { ...lesson, child: "Ben" } },
  ],
};

describe("financial review", () => {
  it("retains both siblings even when the invoice total is unchanged", () => {
    const result = readReview(preview);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].label).toContain("Ava");
    expect(result.rows[1].label).toContain("Ben");
    expect(result.rows[0].before).toContain("S$35.00");
    expect(result.rows[0].after).toMatch(/package/i);
    expect(result.rows[1].after).toContain("S$35.00");
    expect(result.recorded).toEqual(["Coach One"]);
  });
  it("separates projected net and gross from an individual charge", () => {
    const invoice = { kind: "invoice", family: "Family One", billing_month: "2026-09-01", gross: 70, discount: 5, credit: 15, debit: 2, due: 52 };
    const result = readReview({ ...preview, changes: [{ before: null, after: invoice }] });
    expect(result.rows[0].after).toContain("S$52.00");
    expect(result.rows[0].after).toContain("S$70.00");
    expect(result.rows[0].after).toContain("S$15.00");
  });
  it.each([
    { proof: "" }, { confirmed: true }, { changes: null }, { recorded_by: [null] },
    { changes: [{ before: null, after: null }] },
    { changes: [{ before: lesson, after: { ...lesson, amount: null } }] },
    { changes: [{ before: lesson, after: { ...lesson, kind: "unknown" } }] },
  ])("refuses an incomplete or already used preview %#", (bad) => {
    expect(() => readReview({ ...preview, ...bad })).toThrow();
  });
});

it("distinguishes a new package from a previous credit balance", () => {
  const after = { kind: "package", family: "Family One", name: "Group", package: "new",
    status: "active", rate: 30, remaining: 3, start_date: "2026-09-01", expires_on: "2026-09-30",
    student_id: null, payable: 150, discount: 0 };
  const [row] = readReview({ ...preview, changes: [{ before: null, after }] }).rows;
  expect(row.before).toBe("None");
  expect(row.after).toContain("3 credits left");
  expect(row.after).toContain("S$30.00");
  expect(row.after).toContain("S$150.00");
});
it("refuses impossible credit balances and unpriced invoice lessons", () => {
  const pack = { ...own, remaining: -1 };
  for (const after of [pack, { ...lesson, amount: 0 }]) {
    expect(() => readReview({ ...preview, changes: [{ before: null, after }] })).toThrow();
  }
});

const own = { family: "Family One", kind: "package", name: "Group", package: "held", student_id: "ava",
  status: "active", rate: 30, remaining: 3, start_date: "2026-09-01", expires_on: null, payable: 90, discount: 0 };
it.each(["family", "student_id", "expires_on", "payable", "discount"])("requires the package field %s", field => {
  const after = Object.fromEntries(Object.entries(own).filter(([key]) => key !== field));
  expect(() => readReview({ ...preview, changes: [{ before: null, after }] })).toThrow();
});
it("shows a child name for reassignment without changed lessons", () => {
  const change = { before: own, after: { ...own, student_id: "ben" } };
  const [row] = readReview({ ...preview, changes: [change] }, new Map([["ava", "Ava"], ["ben", "Ben"]])).rows;
  expect(row.before).toContain("Ava");
  expect(row.after).toContain("Ben");
});

it("refuses a missing, incomplete or substituted selection before confirmation", () => {
  const id = "d7500000-0000-0000-0000-000000000001";
  const other = "d7500000-0000-0000-0000-000000000002";
  const group = { id, title: "Club", starts: "09:00:00", location: null, coach: "Lee", can_void: true, can_restore: false };
  for (const classes of [null, [], [group, group], [{ ...group, id: other }], [{ ...group, starts: null }]]) {
    expect(() => readReview({ ...preview, classes }, new Map(), [id])).toThrow();
  }
  expect(readReview({ ...preview, classes: [group] }, new Map(), [id]).classes).toEqual(["09:00 · Club · Lee · 00000001"]);
});

it("orders classes by lesson time and keeps a reference for identical names", () => {
  const row = { id: "d7500000-0000-0000-0000-000000000001", title: "Club", starts: "11:00:00", location: null, coach: "Lee", can_void: true, can_restore: false };
  const first = { ...row, id: "d7500000-0000-0000-0000-000000000002", starts: "09:00:00" };
  const labels = readReview({ ...preview, classes: [row, first] }, new Map(), [row.id, first.id]).classes;
  expect(labels[0]).toMatch(/^09:00.*00000002/);
  expect(labels[1]).toMatch(/^11:00.*00000001/);
});

it("identifies an empty class closure without inventing a student or price", () => {
  const before = { kind: "closure", class_id: "d7500000-0000-0000-0000-000000000001", title: "Club", start_time: "11:00:00", session_date: "2027-01-05" };
  const [row] = readReview({ ...preview, changes: [{ before, after: null }] }).rows;
  expect(row.label).toContain("Club");
  expect(row.before).toContain("Closed");
  expect(row.after).toBe("Open");
});

it("keeps an empty closure closed when a new child's holiday mark replaces the empty roster", () => {
  const before = { kind: "closure", class_id: "d7500000-0000-0000-0000-000000000001", title: "Club", start_time: "11:00:00", session_date: "2027-01-05" };
  const after = { ...lesson, class_id: before.class_id, status: "holiday", disposition: "free", amount: 0 };
  const [row] = readReview({ ...preview, changes: [{ before, after: null }, { before: null, after }] }, new Map(), undefined, "void").rows;
  expect(row.after).toMatch(/^Closed/);
});
