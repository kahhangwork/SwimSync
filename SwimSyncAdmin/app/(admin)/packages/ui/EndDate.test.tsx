import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useEndDate } from "../domain/useEndDate";
import type { Product, Purchase } from "../types";
import { EndDateModal } from "./EndDateModal";

const rpc = vi.hoisted(() => ({ setPackageEndDateRemoved: vi.fn() }));
vi.mock("../dao/packages.rpc", () => rpc);
vi.mock("@/lib/supabase", () => { throw new Error("tripwire: reached the real supabase client"); });
vi.mock("@/lib/lessonDates", async (real) => ({ ...(await real<typeof import("@/lib/lessonDates")>()), todayInSg: () => "2026-12-25" }));

const reload = vi.fn();
const products = [{ id: "dated", no_expiry: false }, { id: "open", no_expiry: true }] as Product[];
const pack = (over: Partial<Purchase>) => ({
  id: "p1", parent_name: "Alice Tan", name: "10 lessons", lessons_remaining: 6, status: "active", product_id: "dated", no_expiry: false, ...over,
}) as Purchase;

function Harness({ p }: { p: Purchase }) {
  const form = useEndDate({ setBusy: vi.fn(), reload, products });
  return (
    <>
      <button onClick={() => form.open(p)}>{form.actionFor(p) ?? "nothing offered"}</button>
      <EndDateModal form={form} busy={false} />
    </>
  );
}
const show = (p: Purchase) => {
  render(<Harness p={p} />);
  fireEvent.click(screen.getByRole("button"));
};
const save = (name: string) => act(async () => { fireEvent.click(screen.getAllByRole("button", { name }).at(-1)!); });

beforeEach(() => vi.clearAllMocks());

it.each([
  [pack({}), "Remove end date"],
  [pack({ no_expiry: true }), "Restore end date"],
  [pack({ no_expiry: true, product_id: "open" }), "nothing offered"],
  [pack({ status: "cancelled" }), "nothing offered"],
  [pack({ status: "exhausted" }), "nothing offered"],
])("offers only what the database allows (%#)", (p, label) => {
  render(<Harness p={p} />);
  expect(screen.getByRole("button").textContent).toBe(label);
});

it("removing says what a missed lesson will cost, then saves once", async () => {
  rpc.setPackageEndDateRemoved.mockResolvedValue({ data: null, error: null });
  show(pack({}));
  expect(screen.getByText(/each lesson missed without notice from now on uses 1 lesson/)).toBeTruthy();
  expect(rpc.setPackageEndDateRemoved).not.toHaveBeenCalled();
  await save("Remove end date");
  expect(rpc.setPackageEndDateRemoved.mock.calls).toEqual([["p1", true]]);
  expect(reload).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Remove the end date?")).toBeNull();
});

it.each([["2027-02-01", "It now ends on 1 Feb 2027.", false], ["2026-12-01", "It ended on 1 Dec 2026.", true]])(
  "restoring to %s says so", async (end, text, extend) => {
    rpc.setPackageEndDateRemoved.mockResolvedValue({ data: end, error: null });
    show(pack({ no_expiry: true }));
    await save("Restore end date");
    expect(rpc.setPackageEndDateRemoved.mock.calls).toEqual([["p1", false]]);
    expect(screen.getByRole("status").textContent).toContain(text);
    expect(screen.queryByText(/Use Extend/) !== null).toBe(extend);
  });

it.each([
  [() => Promise.resolve({ data: null, error: { code: "23514", message: "Only an active package can have its end date removed or restored." } }), "Only an active package can have its end date removed or restored."],
  [() => Promise.resolve({ data: null, error: { code: "57014", message: "canceling statement" } }), /Could not confirm the change/],
  [() => Promise.reject(new TypeError("Failed to fetch")), /Could not confirm the change/],
])("a failed save stays open and says so (%#)", async (reply, text) => {
  rpc.setPackageEndDateRemoved.mockImplementation(reply);
  show(pack({}));
  await save("Remove end date");
  expect(screen.getByRole("alert").textContent).toMatch(text);
  expect(reload).not.toHaveBeenCalled();
});
