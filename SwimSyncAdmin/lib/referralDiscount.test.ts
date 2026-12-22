import { describe, it, expect } from "vitest";
import { computeReferralDiscount, discountLabel } from "./referralDiscount";

describe("computeReferralDiscount mirrors the SQL", () => {
  it("percent 10 of 320 = 32", () => {
    expect(computeReferralDiscount("percent", 10, 320)).toBe(32);
  });
  it("amount 25 = 25", () => {
    expect(computeReferralDiscount("amount", 25, 320)).toBe(25);
  });
  it("caps a fixed discount at the price (amount_payable >= 0, D10)", () => {
    expect(computeReferralDiscount("amount", 999, 320)).toBe(320);
  });
  it("null type is 0", () => {
    expect(computeReferralDiscount(null, 10, 320)).toBe(0);
  });
});

describe("discountLabel", () => {
  it("formats percent, amount and none", () => {
    expect(discountLabel("percent", 10)).toBe("10% off");
    expect(discountLabel("amount", 25)).toBe("S$25.00 off");
    expect(discountLabel(null, 0)).toBe("no discount");
  });
});
