import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { CloseMonthCard } from "./CloseMonthCard";
import { GenerationPanel } from "./GenerationPanel";

it("explains manual billing without generating or changing the billing month", () => {
  const onGenerate = vi.fn();
  const setGenMonth = vi.fn();
  render(
    <CloseMonthCard>
      <GenerationPanel genMonth="2026-08" setGenMonth={setGenMonth} latestBillableMonth="2026-08" generating={false} onGenerate={onGenerate} genResult={null} />
    </CloseMonthCard>
  );
  const card = within(screen.getByTestId("close-month"));
  expect(card.getByRole("heading", { name: "Close the month" })).toBeTruthy();
  expect(screen.queryByText(/required attendance/)).toBeNull();
  fireEvent.click(card.getByRole("button", { name: "About manual billing" }));
  expect(screen.getByText(/required attendance/).textContent).toMatch(/automatic billing off/);
  expect(screen.getAllByRole("button", { name: /generate invoices/i })).toHaveLength(1);
  expect(onGenerate).not.toHaveBeenCalled();
  expect(setGenMonth).not.toHaveBeenCalled();
});
