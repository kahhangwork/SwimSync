import { describe, it, expect } from "vitest";
import { invoicePayments, moneyOrDash, formatMonth } from "./accounting";

describe("moneyOrDash", () => {
  it("formats a number as SGD with two decimals", () => {
    expect(moneyOrDash(190)).toBe("S$190.00");
    expect(moneyOrDash(10)).toBe("S$10.00");
  });

  it("groups thousands", () => {
    expect(moneyOrDash(1234.5)).toBe("S$1,234.50");
  });

  it("renders a withheld figure (null) as a dash — never S$0", () => {
    expect(moneyOrDash(null)).toBe("—");
  });

  it("renders a genuine zero as S$0.00, not a dash", () => {
    expect(moneyOrDash(0)).toBe("S$0.00");
  });

  it("puts a negative sign OUTSIDE the currency marker", () => {
    expect(moneyOrDash(-1234.5)).toBe("-S$1,234.50");
  });
});

describe("invoicePayments", () => {
  it("splits the month's invoices into paid and outstanding", () => {
    expect(invoicePayments({ revenue_invoiced: 1165, revenue_balance_adjustment: 0, outstanding: 165 }))
      .toEqual({ paid: 1000, outstanding: 165, earlierDebt: 0, paidShare: 1000 / 1165 });
  });

  it("counts an earlier month's debt on both sides, so an unpaid invoice is never a negative payment", () => {
    expect(invoicePayments({ revenue_invoiced: 100, revenue_balance_adjustment: 15, outstanding: 115 }))
      .toEqual({ paid: 0, outstanding: 115, earlierDebt: 15, paidShare: 0 });
  });

  it("rounds to the cent, so nothing paid never reads as -S$0.00", () => {
    const { paid } = invoicePayments({ revenue_invoiced: 0.1, revenue_balance_adjustment: 0.7, outstanding: 0.8 })!;
    expect(0.1 + 0.7 - 0.8).toBeLessThan(0);
    expect(moneyOrDash(paid)).toBe("S$0.00");
  });

  it.each(["revenue_invoiced", "revenue_balance_adjustment", "outstanding"])("claims nothing while %s is unknown", (unknown) => {
    const known = { revenue_invoiced: 100, revenue_balance_adjustment: 15, outstanding: 50 };
    expect(invoicePayments({ ...known, [unknown]: null })).toBeNull();
  });

  it("has nothing to split when no invoice asked for money", () => {
    expect(invoicePayments({ revenue_invoiced: 0, revenue_balance_adjustment: 0, outstanding: 0 })).toBeNull();
  });
});

describe("formatMonth", () => {
  it("turns YYYY-MM into a readable month", () => {
    expect(formatMonth("2026-07")).toBe("July 2026");
    expect(formatMonth("2026-01")).toBe("January 2026");
  });

  it("passes a non-YYYY-MM string through unchanged", () => {
    expect(formatMonth("whatever")).toBe("whatever");
  });

  it("passes an out-of-range month through instead of rolling it over", () => {
    expect(formatMonth("2026-13")).toBe("2026-13");
    expect(formatMonth("2026-00")).toBe("2026-00");
  });
});
