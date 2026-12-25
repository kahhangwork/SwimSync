import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PayoutRow } from "../types";
import { PayrollCard } from "./PayrollCard";

const payouts: PayoutRow[] = Array.from({ length: 51 }, (_, n) => ({
  id: "p-" + n, coach_id: "c-" + n, coach_name: "Coach " + n, gross_amount: n * 2,
  status: n === 1 ? "paid" : "draft", lines: [], grossOk: true,
  summary: { lessons: n, itemTotal: n * 2, adjustmentTotal: n === 50 ? -2 : 0 },
}));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search payouts"), { target: { value } });

function setup(rows = payouts, loadError: string | null = null, loadingPayouts = false, period = "2026-09") {
  const actions = { handleMarkPaid: vi.fn(), handleRun: vi.fn(), setPeriod: vi.fn(), retry: vi.fn(), setExpanded: vi.fn() };
  render(<PayrollCard period={period} busy={false} message="Run notice" loadError={loadError}
    loadingPayouts={loadingPayouts} payouts={rows} expanded={null} {...actions} />);
  return actions;
}

it("hides failed rows and retains calculation for recovery", () => {
  const actions = setup(payouts, "Missing cover details");
  expect(screen.queryByText("Coach 0")).toBeNull();
  expect(screen.queryByText("No payouts for this month yet.")).toBeNull();
  expect(screen.queryByText("Mark paid")).toBeNull();
  expect(screen.getByRole("alert").textContent).toContain("Missing cover details");
  click("Calculate payroll");
  expect(actions.handleRun).toHaveBeenCalledOnce();
  click("Retry");
  expect(actions.retry).toHaveBeenCalledTimes(1);
});

it("shows loading instead of empty or payable data while a new month loads", () => {
  const actions = setup(payouts, null, true);
  expect(screen.getByText(/Loading payouts/)).toBeTruthy();
  expect(screen.queryByText("Coach 0")).toBeNull();
  click("Calculate payroll");
  expect(actions.handleRun).not.toHaveBeenCalled();
});

it("preserves mismatch warnings and allows recalculation but refuses payment", () => {
  const actions = setup([{ ...payouts[0], grossOk: false, gross_amount: 90 }]);
  expect(screen.getByText("re-run payroll")).toBeTruthy();
  click("Mark paid");
  expect(actions.handleMarkPaid).not.toHaveBeenCalled();
  click("Calculate payroll");
  expect(actions.handleRun).toHaveBeenCalledTimes(1);
});

it("orders before paging and targets the payout ID after narrowing by a correction", () => {
  const actions = setup();
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
  click("Next");
  expect(screen.getByText("51–51 of 51")).toBeTruthy();
  click("Amount");
  expect(within(screen.getAllByRole("row")[1]).getByText("Coach 50")).toBeTruthy();
  search("correction");
  expect(screen.getByText("−S$2.00 correction")).toBeTruthy();
  expect(screen.getByText("S$100.00")).toBeTruthy();
  click("Coach 50");
  expect(actions.setExpanded.mock.calls).toEqual([["p-50"]]);
  click("Mark paid");
  expect(screen.getByText(/You sent/).textContent).toBe("You sent Coach 50 S$100.00 for Sept 2026.");
  click("Not yet");
  expect(actions.handleMarkPaid).not.toHaveBeenCalled();
  click("Mark paid");
  click("Yes, it's paid");
  expect(screen.queryByText(/You sent/)).toBeNull();
  expect(actions.handleMarkPaid.mock.calls).toEqual([["p-50"]]);
  search("Paid");
  expect(screen.getByText("Frozen")).toBeTruthy();
  expect(screen.queryByText("Mark paid")).toBeNull();
  expect(screen.getByText("Run notice")).toBeTruthy();
});

it("uses stable coach IDs for namesakes and exposes all data filters", async () => {
  setup([payouts[0], { ...payouts[1], coach_name: "Coach 0" }]);
  click("Filters");
  expect(screen.getAllByRole("option").map(o => o.textContent)).toEqual(["Coach", "Lessons", "Amount", "Status"]);
  fireEvent.click(await screen.findByRole("checkbox", { name: /Coach 0.*c-1/ }));
  click("Apply");
  expect(screen.getByText("Frozen")).toBeTruthy();
  expect(screen.queryByText("Mark paid")).toBeNull();
});

it("never offers payments for a cleared month", () => {
  setup([payouts[0]], null, false, "");
  expect(screen.queryByText("Mark paid")).toBeNull();
  expect(screen.getByText(/Choose a month/)).toBeTruthy();
});

it("clears the previous month's search when switching months", () => {
  const props = { busy: false, message: null, loadError: null, loadingPayouts: false, payouts,
    expanded: null, setPeriod: vi.fn(), handleRun: vi.fn(), retry: vi.fn(), setExpanded: vi.fn(), handleMarkPaid: vi.fn() };
  const { rerender } = render(<PayrollCard {...props} period="2026-09" />);
  search("Coach 50");
  rerender(<PayrollCard {...props} period="2026-10" />);
  expect(screen.getByLabelText("Search payouts")).toHaveProperty("value", "");
  expect(screen.getByText("Coach 0")).toBeTruthy();
});

it("adds up the month beside the month picker, and shows no total while the read failed or is loading", () => {
  setup();
  expect(screen.getByTestId("payroll-total").textContent).toBe("S$2,550.00 in total");
  document.body.innerHTML = "";
  setup(payouts, "offline");
  setup(payouts, null, true);
  setup([]);
  expect(screen.queryByTestId("payroll-total")).toBeNull();
});
