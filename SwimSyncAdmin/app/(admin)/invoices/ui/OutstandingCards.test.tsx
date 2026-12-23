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
    render(<OutstandingCards summary={summary} known search="" picked="" onPick={() => {}} />);
    expect(screen.getByText("S$1,260.00")).toBeTruthy();
    expect(screen.getByText("S$630.00")).toBeTruthy();
    expect(screen.getByText("S$210.00")).toBeTruthy();
    expect(screen.getByText("1 invoice")).toBeTruthy();
  });

  it("never shows S$0.00 for an amount it could not load", () => {
    const none = { amount: 0, invoices: 0 };
    render(<OutstandingCards summary={{ total: none, overdue: none, claimed: none }} known={false} search="" picked="" onPick={() => {}} />);
    expect(screen.getAllByText("—")).toHaveLength(3);
    expect(screen.queryByText(/S\$/)).toBeNull();
  });

  it("labels the search scope across all pages", () => {
    render(<OutstandingCards summary={summary} known search=" lim " picked="" onPick={() => {}} />);
    expect(screen.getByText("5 invoices matching “lim”")).toBeTruthy();
  });
});
