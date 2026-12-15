
import { describe, expect, it } from "vitest";
import { formatBillingMonth } from "./dashboardRows";

describe("formatBillingMonth", () => {
  it("renders a billing month as short month + year", () => {
    expect(formatBillingMonth("2026-08")).toBe("Aug 2026");
  });

  it("handles both ends of the year", () => {
    expect(formatBillingMonth("2026-01")).toBe("Jan 2026");
    expect(formatBillingMonth("2026-12")).toBe("Dec 2026");
  });

  it("is zone-independent — the reason it may skip the SGT pin", () => {
    const before = process.env.TZ;
    try {
      process.env.TZ = "America/New_York";
      expect(formatBillingMonth("2026-08")).toBe("Aug 2026");
    } finally {
      process.env.TZ = before;
    }
  });
});
