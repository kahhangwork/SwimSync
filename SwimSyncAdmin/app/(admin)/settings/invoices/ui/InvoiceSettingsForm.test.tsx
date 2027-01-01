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
  db = { auto_invoice_enabled: true, invoice_run_day: 7, invoice_payment_days: 14 };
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
  expect(["Send from day", "Days to pay"].map((label) => {
    const field = screen.getByLabelText(label) as HTMLInputElement;
    return [field.id, field.value];
  })).toEqual([["run-day", "7"], ["payment-days", "14"]]);
  expect(screen.getByRole("link", { name: "Monthly invoices" }).getAttribute("href")).toBe("/invoices");
  expect(screen.getByText(/New invoices only/)).toBeTruthy();
  expect(bar()).toBeNull();
});

it("writes only days to pay, and only on Save", async () => {
  await open();
  type("payment-days", "21");
  expect(h.save).not.toHaveBeenCalled();
  await press("Save changes");
  expect(h.save.mock.calls).toEqual([["t1", { invoice_payment_days: 21 }, { invoice_payment_days: 14 }]]);
  expect(bar()!.textContent).toBe("Saved");
});

it("Discard brings the saved number back", async () => {
  await open();
  type("payment-days", "21");
  await press("Discard");
  expect([at("payment-days").value, bar()]).toEqual(["14", null]);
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

it("shows a role that can only view the values, locked", async () => {
  h.level = "view";
  await open();
  expect(at("run-day").value).toBe("7");
  for (const field of [auto(), at("run-day"), at("payment-days")]) {
    expect(field.matches(":disabled")).toBe(true);
  }
  fireEvent.click(auto());
  type("payment-days", "21");
  expect([at("payment-days").value, bar()]).toEqual(["14", null]);
});

it("asks when someone else changed the same setting first", async () => {
  await open();
  type("payment-days", "21");
  db.invoice_payment_days = 30;
  await press("Save changes");
  expect(h.save).not.toHaveBeenCalled();
  expect(screen.getByText("Someone else changed this")).toBeTruthy();
  expect(screen.getByText("Saved now: 30 days")).toBeTruthy();
  expect(screen.getByText("Yours: 21 days")).toBeTruthy();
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
