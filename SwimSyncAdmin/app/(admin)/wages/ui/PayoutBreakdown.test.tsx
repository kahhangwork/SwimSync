import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { buildLessonLines, summarisePayout } from "../domain/payoutItems";
import { PayoutBreakdown } from "./PayoutBreakdown";

const lines = buildLessonLines(Array.from({ length: 51 }, (_, i) => ({
  id: String(i), lesson_session_id: "lesson-" + i, class_title: "Group " + String(i).padStart(2, "0"),
  session_date: "2026-10-01", basis: "flat", minutes: null, amount: i === 50 ? -5 : i,
  is_adjustment: i === 50, original_period: i === 50 ? "2026-09" : null,
})), [], "coach");
const summary = summarisePayout(lines);
const payout = { id: "payout", coach_id: "coach", coach_name: "Coach", gross_amount: summary.itemTotal,
  status: "draft" as const, lines, summary, grossOk: true };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const first = () => within(screen.getAllByRole("row")[1]).getAllByRole("cell")[1].textContent;

it("paginates complete grouped lines, sorting actual amounts and retaining the payout scope", async () => {
  render(<PayoutBreakdown p={payout} />);
  expect(screen.getAllByRole("row")).toHaveLength(51);
  click("Next");
  expect(first()).toContain("Group 50");
  click("Amount");
  expect(first()).toContain("Group 49");
  click("Amount");
  expect(first()).toContain("Group 50");
  fireEvent.change(screen.getByLabelText("Search payout lines"), { target: { value: "2026-09" } });
  expect(screen.getAllByRole("row")).toHaveLength(2);
  expect(screen.getByText("−S$5.00")).toBeTruthy();
  click("Clear all");
  click("Filters");
  expect(screen.getAllByRole("option").map(option => option.textContent)).toEqual(["Date", "Class", "Detail", "Amount"]);
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "amount" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "−S$5.00" }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  expect(payout.summary).toEqual({ lessons: 50, itemTotal: 1220, adjustmentTotal: -5 });
});
