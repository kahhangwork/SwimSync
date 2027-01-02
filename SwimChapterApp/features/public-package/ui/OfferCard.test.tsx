import React from "react";
import { render, screen } from "@testing-library/react-native";
import { OfferCard } from "./OfferCard";
import type { PublicPackage } from "../types";

const pkg: PublicPackage = {
  business_name: "Coach",
  paynow_uen: null,
  paynow_mobile: null,
  reference: "PKG-2026-0009",
  amount: 288,
  total_value: 320,
  discount_amount: 32,
  package_name: "10 lessons",
  lesson_count: 10,
  rate: 32,
  start_date: null,
  valid_until_preview: null,
  no_expiry: false,
  status: "pending",
  paid_claimed_at: null,
};

function renderCard(p: PublicPackage) {
  render(
    <OfferCard pkg={p} startDate={null} validUntil={null} active={false} pending qrDataUrl={null} saveQr={jest.fn()} claimed={false} claiming={false} claimPaid={jest.fn()} />
  );
}

describe("OfferCard is a PRICE surface (§7.166)", () => {
  it("the Amount is amount_payable, with the discount spelled out beside the package's worth", () => {
    renderCard(pkg);
    expect(screen.getByText("S$288.00")).toBeTruthy();
    expect(screen.getByText("S$320.00 − S$32.00 referral discount")).toBeTruthy();
    expect(screen.getByText("10 lessons · S$32.00 each")).toBeTruthy();
  });

  it("says No end date only when the package has none", () => {
    renderCard(pkg);
    expect(screen.queryByText(/end date/)).toBeNull();
    renderCard({ ...pkg, no_expiry: true });
    expect(screen.getByText("No end date")).toBeTruthy();
    expect(screen.queryByText(/Valid until/)).toBeNull();
  });

  it("no discount: one amount, and no discount line", () => {
    renderCard({ ...pkg, amount: 320, discount_amount: 0 });
    expect(screen.getByText("S$320.00")).toBeTruthy();
    expect(screen.queryByText(/referral discount/)).toBeNull();
  });
});
