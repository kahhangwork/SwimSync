import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { InvoiceSettings } from "../types";

const h = vi.hoisted(() => ({ level: "edit", load: vi.fn(), save: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: { billing: h.level } } }),
}));
vi.mock("../dao/invoiceSettings.repo", () => ({
  loadInvoiceSettings: (...args: unknown[]) => h.load(...args), saveInvoiceSettings: (...args: unknown[]) => h.save(...args),
}));

import { InvoiceSettingsForm } from "./InvoiceSettingsForm";

let db: InvoiceSettings;

beforeEach(() => {
  sessionStorage.clear();
  h.level = "edit";
  db = { auto_invoice_enabled: true, invoice_run_day: 7, invoice_payment_days: 14, paynow_uen: "201403121W", paynow_mobile: "91234567" };
  h.load = vi.fn(async () => ({ data: { ...db }, error: null }));
  h.save = vi.fn(async (_tenant: string, patch: Partial<InvoiceSettings>) => {
    Object.assign(db, patch);
    return { data: { ...db }, error: null, status: 200 };
  });
});

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
async function open() {
  render(<InvoiceSettingsForm />);
  await flush();
}
const at = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.change(at(id), { target: { value } });
const auto = () => screen.getByRole("switch", { name: "Send invoices automatically" });
const example = () => screen.getByTestId("settings-example").textContent;
const bar = () => screen.queryByTestId("save-bar");
async function press(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
  await flush();
}

it("shows the saved values, labelled, with nothing to save", async () => {
  await open();
  expect(auto().getAttribute("aria-checked")).toBe("true");
  expect(["Send from day", "Days to pay", "PayNow UEN", "Or PayNow mobile"].map((label) => {
    const field = screen.getByLabelText(label) as HTMLInputElement;
    return [field.id, field.value];
  })).toEqual([["run-day", "7"], ["payment-days", "14"], ["paynow-uen", "201403121W"], ["paynow-mobile", "91234567"]]);
  expect(screen.getByRole("link", { name: "Monthly invoices" }).getAttribute("href")).toBe("/invoices");
  expect(screen.getByText(/New invoices only/)).toBeTruthy();
  expect(bar()).toBeNull();
});

it("doesn't count an old, untidy number as a change until it is edited", async () => {
  db.paynow_mobile = "+65 9123 4567";
  await open();
  expect([at("paynow-mobile").value, bar()]).toEqual(["+65 9123 4567", null]);
  fireEvent.focus(at("paynow-mobile"));
  fireEvent.blur(at("paynow-mobile"));
  expect(bar()).toBeNull();
});

it.each<[string, () => void, Partial<InvoiceSettings>, Partial<InvoiceSettings>]>([
  ["days to pay", () => type("payment-days", "21"), { invoice_payment_days: 21 }, { invoice_payment_days: 14 }],
  ["the UEN", () => type("paynow-uen", " T12LL3456A "), { paynow_uen: "T12LL3456A", paynow_mobile: "91234567" }, { paynow_uen: "201403121W", paynow_mobile: "91234567" }],
  ["the mobile", () => type("paynow-mobile", "+65 9876 5432"), { paynow_uen: "201403121W", paynow_mobile: "98765432" }, { paynow_uen: "201403121W", paynow_mobile: "91234567" }],
  ["a blank UEN", () => type("paynow-uen", "  "), { paynow_uen: null, paynow_mobile: "91234567" }, { paynow_uen: "201403121W", paynow_mobile: "91234567" }],
  ["a blank mobile", () => type("paynow-mobile", ""), { paynow_uen: "201403121W", paynow_mobile: null }, { paynow_uen: "201403121W", paynow_mobile: "91234567" }],
])("writes only %s, and only on Save", async (_name, change, patch, seen) => {
  await open();
  change();
  expect(h.save).not.toHaveBeenCalled();
  await press("Save changes");
  expect(h.save.mock.calls).toEqual([["t1", patch, seen]]);
  expect(bar()!.textContent).toBe("Saved");
});

it("lets you type the same number with spaces, which changes nothing", async () => {
  await open();
  type("paynow-mobile", "9123 4567");
  expect([at("paynow-mobile").value, bar()]).toEqual(["9123 4567", null]);
  fireEvent.blur(at("paynow-mobile"));
  expect(at("paynow-mobile").value).toBe("91234567");
});

it("Discard brings the saved number back", async () => {
  await open();
  type("paynow-mobile", "9876 5432");
  await press("Discard");
  expect([at("paynow-mobile").value, bar()]).toEqual(["91234567", null]);
});

it.each([
  ["payment-days", "0", /days to pay as a whole number from 1 to 90/],
  ["payment-days", "91", /days to pay as a whole number from 1 to 90/],
])("refuses %s %j instead of changing it to something allowed", async (id, value, message) => {
  await open();
  type(id, value);
  await press("Save changes");
  expect(screen.getByRole("alert").textContent).toMatch(message);
  expect(at(id).value).toBe(value);
  expect(h.save).not.toHaveBeenCalled();
});

it("warns about a mobile that can't make a QR code when there is no UEN, but still saves it", async () => {
  await open();
  expect(screen.queryByText(/Too short|8 digits/)).toBeNull();
  type("paynow-mobile", "964");
  expect(screen.queryByText(/no QR/)).toBeNull();
  type("paynow-uen", "");
  expect(screen.getByText(/Too short to be a phone number/)).toBeTruthy();
  expect(screen.getByText(/isn't 8 digits.*parents will see no QR/)).toBeTruthy();
  await press("Save changes");
  expect(h.save.mock.calls).toEqual([["t1", { paynow_uen: null, paynow_mobile: "964" }, { paynow_uen: "201403121W", paynow_mobile: "91234567" }]]);
  expect(screen.getByText(/isn't 8 digits/)).toBeTruthy();
});

it.each([true, false])("shows automatic billing saved as %s and its day, but neither can be changed", async (saved) => {
  db.auto_invoice_enabled = saved;
  await open();
  expect(screen.getByText(/Automatic billing isn't available yet/)).toBeTruthy();
  expect(example()).toMatch(/^Invoices are made when you press Generate invoices/);
  expect([auto().matches(":disabled"), at("run-day").matches(":disabled"), at("payment-days").matches(":disabled")]).toEqual([true, true, false]);
  fireEvent.click(auto());
  type("run-day", "12");
  expect([auto().getAttribute("aria-checked"), at("run-day").value, bar()]).toEqual([String(saved), "7", null]);
});

it("a change to automatic billing left unsaved before it was locked is dropped, never saved", async () => {
  sessionStorage.setItem("swimsync-settings:u1:t1:invoices", JSON.stringify({
    auto_invoice_enabled: { base: { auto_invoice_enabled: true }, mine: { auto_invoice_enabled: false } },
    invoice_payment_days: { base: { invoice_payment_days: 14 }, mine: { invoice_payment_days: 21 } },
  }));
  await open();
  expect([auto().getAttribute("aria-checked"), at("payment-days").value]).toEqual(["true", "21"]);
  await press("Save changes");
  expect(h.save.mock.calls).toEqual([["t1", { invoice_payment_days: 21 }, { invoice_payment_days: 14 }]]);
});

it("shows a role that can only view the values, locked, with the PayNow help still open to it", async () => {
  h.level = "view";
  await open();
  expect(at("run-day").value).toBe("7");
  for (const field of [auto(), at("run-day"), at("payment-days"), at("paynow-uen"), at("paynow-mobile")]) {
    expect(field.matches(":disabled")).toBe(true);
  }
  fireEvent.click(auto());
  type("paynow-uen", "X");
  expect([at("paynow-uen").value, bar()]).toEqual(["201403121W", null]);
  fireEvent.click(screen.getByRole("button", { name: "About PayNow details" }));
  expect(screen.getByText(/The QR fixes the amount and reference/)).toBeTruthy();
});

it("asks when someone else changed the same setting first", async () => {
  await open();
  type("paynow-mobile", "98765432");
  db.paynow_mobile = "81112222";
  await press("Save changes");
  expect(h.save).not.toHaveBeenCalled();
  expect(screen.getByText("Someone else changed this")).toBeTruthy();
  expect(screen.getByText("Saved now: 81112222")).toBeTruthy();
  expect(screen.getByText("Yours: 98765432")).toBeTruthy();
});

it("says so when a save is refused, and keeps what was typed", async () => {
  h.save.mockResolvedValue({ data: null, error: { message: "not allowed" }, status: 403 });
  await open();
  type("payment-days", "21");
  await press("Save changes");
  expect(screen.getByRole("alert").textContent).toBe("Not saved: Days to pay (not allowed)");
  expect(at("payment-days").value).toBe("21");
});

it("shows no values at all when they can't be loaded", async () => {
  h.load.mockResolvedValue({ data: null, error: { message: "offline" } });
  await open();
  expect(screen.getByRole("alert").textContent).toContain("Could not load these settings.");
  expect(at("run-day")).toBeNull();
});
