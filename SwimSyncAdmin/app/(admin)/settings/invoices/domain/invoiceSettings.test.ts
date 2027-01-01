import { beforeEach, expect, it, vi } from "vitest";

const { calls, from } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq", "is"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  chain.single = async () => { calls.push(["single"]); return { data: "row", error: null }; };
  return { calls, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import { invoiceExample, invoiceSettings } from "./invoiceSettings";
import type { InvoiceSettings } from "../types";

const columns = "auto_invoice_enabled, invoice_run_day, invoice_payment_days";
const on: InvoiceSettings = {
  auto_invoice_enabled: true, invoice_run_day: 7, invoice_payment_days: 14,
};

beforeEach(() => { calls.length = 0; });

it.each<[Partial<InvoiceSettings>]>([
  [{}], [{ invoice_payment_days: 1 }], [{ invoice_payment_days: 90 }],
])("accepts %j", (patch) => expect(invoiceSettings.check({ ...on, ...patch })).toBeNull());

it.each([null, NaN, 0, -1, 91, 1.5])("refuses %s days to pay", (invoice_payment_days) => {
  expect(invoiceSettings.check({ ...on, invoice_payment_days })).toBe("Enter the days to pay as a whole number from 1 to 90.");
  expect(invoiceExample({ ...on, invoice_payment_days }, "2026-12-22")).toBeNull();
});

it.each([
  ["2026-12-22", true, 14, "5 Jan"],
  ["2026-12-22", false, 14, "5 Jan"],
  ["2027-01-31", true, 1, "1 Feb"],
])("on %s, with automatic billing saved as %s and %s days to pay, says who has to act", (today, auto_invoice_enabled, invoice_payment_days, due) =>
  expect(invoiceExample({ ...on, auto_invoice_enabled, invoice_payment_days }, today)).toBe(
    `Invoices are made when you press Generate invoices on Monthly invoices. An invoice created today is due by ${due}.`));

it("describes each value in plain words", () => {
  const { describe } = invoiceSettings;
  expect([describe("auto_invoice_enabled", true), describe("auto_invoice_enabled", false)]).toEqual(["On", "Off"]);
  expect([describe("invoice_run_day", 7), describe("invoice_payment_days", 1), describe("invoice_payment_days", 14)])
    .toEqual(["Day 7 of the month", "1 day", "14 days"]);
});

it("saves days to pay only, never automatic billing or a PayNow number, behind the billing permission", () => {
  expect(invoiceSettings.groups).toEqual([["invoice_payment_days"]]);
  expect([invoiceSettings.id, invoiceSettings.area]).toEqual(["invoices", "billing"]);
});

it("loads the business's three columns", async () => {
  await invoiceSettings.load("t1");
  expect(calls).toEqual([["from", "tenants"], ["select", columns], ["eq", "id", "t1"], ["single"]]);
});

it("saves exactly the patch it is given, only over the value it saw, and reads every column back", async () => {
  expect(await invoiceSettings.save("t1", { invoice_payment_days: 21 }, { invoice_payment_days: null })).toEqual({ data: "row", error: null });
  expect(calls).toEqual([["from", "tenants"], ["update", { invoice_payment_days: 21 }], ["eq", "id", "t1"],
    ["is", "invoice_payment_days", null], ["select", columns], ["single"]]);
});
