import { expect, it } from "vitest";
import { lastMonthMoney } from "./lastMonthMoney";

const row = { billing_month: "2026-11", collected: 8190, billed: 9860 };
const read = (data: (typeof row)[] | null, error: unknown = null) => lastMonthMoney({ data, error }, "2026-12-22");

it("names the month, with the year only when it isn't this year", () => {
  expect(read([row])).toEqual({ status: "ready", month: "November", collected: 8190, billed: 9860, toCome: null });
  expect(lastMonthMoney({ data: [{ ...row, billing_month: "2026-12" }], error: null }, "2027-01-02")).toMatchObject({ month: "December 2026" });
});

it("keeps a closed month of nothing apart from no closed month", () => {
  expect(read([{ ...row, collected: 0, billed: 0 }])).toMatchObject({ status: "ready", collected: 0, billed: 0 });
  expect(read([])).toEqual({ status: "none" });
});

it("fails on an error, no answer or a broken amount, never S$0.00", () => {
  expect(read(null, { message: "x" })).toEqual({ status: "failed" });
  expect(read(null)).toEqual({ status: "failed" });
  expect(read([{ ...row, collected: null as unknown as number }])).toEqual({ status: "failed" });
});

it("shows what is still to come only when it adds up with what was collected", () => {
  const withOwed = (amount: number) => lastMonthMoney({ data: [row], error: null }, "2026-12-22", { amount, families: 8 });
  expect(withOwed(1670)).toMatchObject({ toCome: { amount: 1670, families: 8 } });
  expect(withOwed(1570)).toMatchObject({ collected: 8190, toCome: null });
});
