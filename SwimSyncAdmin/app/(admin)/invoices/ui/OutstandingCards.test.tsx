import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { OutstandingCards } from "./OutstandingCards";

const summary = {
  total: { amount: 1260, invoices: 5 },
  overdue: { amount: 630, invoices: 2 },
  claimed: { amount: 210, invoices: 1 },
};

describe("OutstandingCards", () => {
  it("shows the three amounts with their invoice counts", () => {
    render(<OutstandingCards summary={summary} known search="" capped={false} />);
    expect(screen.getByText("S$1,260.00")).toBeTruthy();
    expect(screen.getByText("S$630.00")).toBeTruthy();
    expect(screen.getByText("S$210.00")).toBeTruthy();
    expect(screen.getByText("1 invoice")).toBeTruthy();
  });

  it("never shows S$0.00 for an amount it could not load", () => {
    const none = { amount: 0, invoices: 0 };
    render(<OutstandingCards summary={{ total: none, overdue: none, claimed: none }} known={false} search="" capped={false} />);
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(screen.queryByText(/S\$/)).toBeNull();
  });

  it("says when the amounts cover only a search, or only the newest invoices", () => {
    const { rerender } = render(<OutstandingCards summary={summary} known search=" lim " capped={false} />);
    expect(screen.getByText("5 invoices matching “lim”")).toBeTruthy();
    rerender(<OutstandingCards summary={summary} known search="" capped />);
    expect(screen.getByText("5 invoices in the latest 1000")).toBeTruthy();
    rerender(<OutstandingCards summary={summary} known search="lim" capped />);
    expect(screen.getByText("5 invoices matching “lim” in the latest 1000")).toBeTruthy();
  });
});
