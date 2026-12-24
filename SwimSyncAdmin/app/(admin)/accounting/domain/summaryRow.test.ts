import { describe, it, expect } from "vitest";
import { toSummary } from "./summaryRow";

const loose = (row: object) => toSummary(row as any);

describe("toSummary", () => {
  it("no row is null (the page then shows loading, never zeros)", () => {
    expect(toSummary(undefined)).toBeNull();
  });

  it("numeric strings become numbers", () => {
    const s = loose({ revenue: "190.00", net: "-5.50", wages_state: "final" })!;
    expect(s.revenue).toBe(190);
    expect(s.net).toBe(-5.5);
    expect(s.wages_state).toBe("final");
  });

  it("maps revenue_packages (Wave 2 U1 — without it the line silently shows —)", () => {
    const s = loose({ revenue_packages: "270.00", wages_state: "final" })!;
    expect(s.revenue_packages).toBe(270);
  });

  it("maps revenue_package_refunds (Wave 2 U2)", () => {
    const s = loose({ revenue_package_refunds: "150.00", wages_state: "final" })!;
    expect(s.revenue_package_refunds).toBe(150);
  });

  it("maps revenue_referral_discount", () => {
    expect(loose({ revenue_referral_discount: "25.50", wages_state: "final" })!.revenue_referral_discount).toBe(25.5);
  });

  it("a withheld figure (null / missing) stays null, never 0", () => {
    const s = loose({ wages: null, wages_state: "run_payouts" })!;
    expect(s.wages).toBeNull();
    expect(s.net).toBeNull();
  });
});
