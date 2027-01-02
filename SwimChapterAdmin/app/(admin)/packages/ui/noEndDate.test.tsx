import { expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import type { ComponentProps } from "react";
import { ConfirmPaymentModal } from "./ConfirmPaymentModal";
import { GenerateOffersModal } from "./GenerateOffersModal";
import { SaleModal } from "./SaleModal";
import { validityText } from "../domain/validity";

vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

const terms = (no_expiry: boolean) => ({ validity_weeks: 37, no_expiry });
const text = () => document.body.textContent ?? "";

it("names the weeks only for a dated package", () => {
  expect([validityText(terms(false)), validityText({ validity_weeks: 1, no_expiry: false }), validityText(terms(true))])
    .toEqual(["37 weeks", "1 week", "No end date"]);
});

it.each([[true, "has no end date", "validity runs"], [false, "validity runs", "no end date"]])(
  "Confirm payment, no end date=%s", (no_expiry, shown, hidden) => {
    const confirming = { parent_name: "Mum", name: "Pack", amount_payable: 300, discount_amount: 0, ...terms(no_expiry) };
    render(<ConfirmPaymentModal {...({ confirming, confirmStart: "2026-12-22", setConfirmStart: vi.fn(), busy: false,
      setConfirming: vi.fn(), confirmPurchase: vi.fn() } as unknown as ComponentProps<typeof ConfirmPaymentModal>)} />);
    expect(text()).toContain(shown);
    expect(text()).not.toContain(hidden);
  });

it.each([[true, "It has no end date.", "37 weeks"], [false, "37 weeks", "no end date"]])(
  "bringing in a package, no end date=%s", (no_expiry, shown, hidden) => {
    const product = { id: "pack", name: "Pack", lesson_count: 10, rate_per_lesson: 30, ...terms(no_expiry) };
    const form = { saleModal: true, saleParent: "", saleProduct: "pack", selectedProduct: product, saleStart: "",
      carried: true, carriedStart: "", carriedLessons: "", saleChildren: [], saleChild: "" };
    render(<SaleModal {...({ form, parents: [], activeProducts: [product], busy: false } as unknown as ComponentProps<typeof SaleModal>)} />);
    expect(text()).toContain(shown);
    expect(text()).not.toContain(hidden);
  });

it.each([
  [{ package_name: "Open", expires_on: null }, "2 left · no end date"],
  [{ package_name: "Dated", expires_on: "2027-01-05" }, "2 left · expires 2027-01-05"],
  [{ package_name: null, expires_on: null }, "2 left"],
])("a renewal row %j reads %s", (row, shown) => {
  const candidate = { parent_id: "p", parent_name: "Mum", parent_phone: null, children: null, lessons_left: 2,
    expired_days_ago: null, student_id: null, chosenProduct: "", chosenStart: "", include: false, has_open_offer: false, ...row };
  render(<GenerateOffersModal {...({ form: { genModal: true, candidates: [candidate] }, activeProducts: [] } as unknown as
    ComponentProps<typeof GenerateOffersModal>)} />);
  expect(text()).toContain(shown + " · no WhatsApp number");
});
