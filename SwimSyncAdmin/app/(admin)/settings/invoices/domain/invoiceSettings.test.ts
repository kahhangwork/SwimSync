import { beforeEach, expect, it, vi } from "vitest";

const { calls, from } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq", "is"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  chain.single = async () => { calls.push(["single"]); return { data: "row", error: null }; };
  return { calls, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import { invoiceExample, invoiceSettings, qrWarning, readMobile, readUen } from "./invoiceSettings";
import type { InvoiceSettings } from "../types";

const columns = "auto_invoice_enabled, invoice_run_day, invoice_payment_days, paynow_uen, paynow_mobile";
const on: InvoiceSettings = {
  auto_invoice_enabled: true, invoice_run_day: 7, invoice_payment_days: 14, paynow_uen: null, paynow_mobile: null,
};

beforeEach(() => { calls.length = 0; });

it.each<[Partial<InvoiceSettings>]>([
  [{}], [{ invoice_run_day: 1, invoice_payment_days: 1 }], [{ invoice_run_day: 28, invoice_payment_days: 90 }],
  [{ paynow_mobile: "964" }],
])("accepts %j", (patch) => expect(invoiceSettings.check({ ...on, ...patch })).toBeNull());

it.each([null, NaN, 0, -1, 29, 1.5])("refuses billing day %s", (invoice_run_day) => {
  expect(invoiceSettings.check({ ...on, invoice_run_day })).toBe("Enter the billing day as a whole number from 1 to 28.");
  expect(invoiceExample({ ...on, invoice_run_day }, "2026-12-22")).toBeNull();
});

it.each([null, NaN, 0, -1, 91, 1.5])("refuses %s days to pay", (invoice_payment_days) => {
  expect(invoiceSettings.check({ ...on, invoice_payment_days })).toBe("Enter the days to pay as a whole number from 1 to 90.");
  expect(invoiceExample({ ...on, invoice_payment_days }, "2026-12-22")).toBeNull();
});

it.each([
  ["2026-12-22", 7, 14, "5 Jan"],
  ["2027-01-31", 28, 1, "1 Feb"],
])("on %s, with billing day %s and %s days to pay, gives the rule and never promises a date to bill", (today, invoice_run_day, invoice_payment_days, due) =>
  expect(invoiceExample({ ...on, invoice_run_day, invoice_payment_days }, today)).toBe(
    `Automatic billing never bills a month before day ${invoice_run_day} of the next one, and needs every lesson marked. ` +
    `Check Monthly invoices after that day. If the month is still open, press Generate Invoices there. An invoice created today is due by ${due}.`));

it("says who has to act when automatic billing is off", () => {
  expect(invoiceExample({ ...on, auto_invoice_enabled: false }, "2026-12-22")).toBe(
    "Invoices go out when you press Generate Invoices on Monthly invoices. An invoice created today is due by 5 Jan.");
});

it.each([
  ["9123 4567", "91234567"], ["+65 9123 4567", "91234567"], ["0065 9123 4567", "91234567"], ["964", "964"], ["  ", null], ["", null],
])("reads mobile %j as %s", (typed, value) => expect(readMobile(typed)).toBe(value));

it("trims a UEN, and reads blank as none", () => {
  expect([readUen(" 201403121W "), readUen("  ")]).toEqual(["201403121W", null]);
});

it("warns about a mobile that can't make a QR code, and only then", () => {
  expect(qrWarning("964", null)).toMatch(/isn't 8 digits.*no QR/);
  expect([qrWarning("91234567", null), qrWarning(null, null), qrWarning("964", "201403121W")]).toEqual([null, null, null]);
});

it("describes each value in plain words", () => {
  const { describe } = invoiceSettings;
  expect([describe("auto_invoice_enabled", true), describe("auto_invoice_enabled", false)]).toEqual(["On", "Off"]);
  expect([describe("invoice_run_day", 7), describe("invoice_payment_days", 1), describe("invoice_payment_days", 14)])
    .toEqual(["Day 7 of the month", "1 day", "14 days"]);
  expect([describe("paynow_uen", "T12LL3456A"), describe("paynow_uen", null), describe("paynow_mobile", null)]).toEqual(["T12LL3456A", "None", "None"]);
});

it("saves each setting on its own, and where parents pay in one go, behind the billing permission", () => {
  expect(invoiceSettings.groups).toEqual([
    ["auto_invoice_enabled"], ["invoice_run_day"], ["invoice_payment_days"], ["paynow_uen", "paynow_mobile"],
  ]);
  expect([invoiceSettings.id, invoiceSettings.area]).toEqual(["invoices", "billing"]);
});

it("loads the business's five columns", async () => {
  await invoiceSettings.load("t1");
  expect(calls).toEqual([["from", "tenants"], ["select", columns], ["eq", "id", "t1"], ["single"]]);
});

it("saves exactly the patch it is given, only over the value it saw, and reads every column back", async () => {
  expect(await invoiceSettings.save("t1", { paynow_mobile: "91234567" }, { paynow_mobile: null })).toEqual({ data: "row", error: null });
  expect(calls).toEqual([["from", "tenants"], ["update", { paynow_mobile: "91234567" }], ["eq", "id", "t1"],
    ["is", "paynow_mobile", null], ["select", columns], ["single"]]);
});
