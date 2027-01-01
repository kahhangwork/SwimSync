import React from "react";
import { Image } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("expo-router", () => {
  const { Text } = require("react-native");
  return { useLocalSearchParams: () => ({ token: mockToken }), Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text> };
});
jest.mock("qrcode", () => ({ __esModule: true, default: { toDataURL: async (p: string) => `data:${p}` } }));
jest.mock("@/store/useAppStore", () => ({ useAppStore: (sel: (s: object) => unknown) => sel({ session: null }) }));
let mockClaim: Promise<unknown>;
jest.mock("@/lib/confirm", () => ({ showNotice: jest.fn(), confirmAction: (_t: string, _m: string, yes: () => void) => yes() }));
let mockToken = "tok-1";
let mockBill: object;
const mockAnswer = async () => ({ ok: true, json: async () => mockBill });
jest.mock("./dao/publicInvoice.api", () => ({ fetchPublicInvoice: () => mockAnswer(), postPublicInvoiceClaim: () => mockClaim }));
jest.mock("@/features/public-package/dao/publicPackage.api", () => ({ fetchPublicPackage: () => mockAnswer(), postPublicPackageClaim: () => mockClaim }));

import InvoicePage from "@/app/invoice/[token]";
import PackagePage from "@/app/package/[token]";

const shared = { business_name: "Look Swim", paynow_uen: null, paynow_mobile: "912345678", amount: 120, paid_claimed_at: null };
const invoice = {
  ...shared, reference: "INV-2026-0001", billing_month: "2026-11", status: "outstanding", due_date: "2026-12-07", is_overdue: false, students: ["Ava"],
};
const offer = {
  ...shared, reference: "PKG-2026-0009", total_value: 120, discount_amount: 0, package_name: "4 lessons", lesson_count: 4, rate: 30,
  start_date: null, valid_until_preview: null, no_expiry: false, status: "pending",
};

describe.each([
  ["invoice", InvoicePage, invoice, "INV-2026-0001"],
  ["package", PackagePage, offer, "PKG-2026-0009"],
])("the public %s page when no QR can be made", (_name, Page, bill, reference) => {
  it("still shows who to pay, the number, the amount and the reference", async () => {
    mockBill = bill;
    render(<Page />);
    expect(await screen.findByText("+65 912345678")).toBeTruthy();
    expect(screen.getByText("PayNow to Look Swim")).toBeTruthy();
    expect(screen.getAllByText("S$120.00").length).toBeGreaterThan(0);
    expect(screen.getByText(new RegExp(reference))).toBeTruthy();
    expect(screen.getByText("I've paid")).toBeTruthy();
    expect(screen.queryByText("Save QR image")).toBeNull();
  });

  it("shows a UEN as it is, and no number when the school has none", async () => {
    mockBill = { ...bill, reference: "REFERENCE-TOO-LONG-FOR-A-PAYNOW-QR", paynow_uen: "T08LL1234A" };
    const { unmount } = render(<Page />);
    expect(await screen.findByText("T08LL1234A")).toBeTruthy();
    unmount();
    mockBill = { ...bill, paynow_mobile: null };
    render(<Page />);
    expect(await screen.findByText(/contact your\s+coach for payment details/)).toBeTruthy();
    expect(screen.queryByText(/PayNow to/)).toBeNull();
  });

  it("never leaves the last bill's QR beside a new bill", async () => {
    const pictures = () => screen.UNSAFE_queryAllByType(Image).filter((i) => String((i.props.source as { uri?: string })?.uri).startsWith("data:"));
    mockToken = "tok-1";
    mockBill = { ...bill, paynow_mobile: "91234567" };
    render(<Page />);
    await waitFor(() => expect(pictures()).toHaveLength(1));
    mockToken = "tok-2";
    mockBill = bill;
    screen.rerender(<Page />);
    expect(await screen.findByText("+65 912345678")).toBeTruthy();
    expect(pictures()).toHaveLength(0);
  });

  it("hides the last bill while the next one loads, so it can't be paid or claimed by mistake", async () => {
    mockToken = "tok-1";
    mockBill = bill;
    render(<Page />);
    expect(await screen.findByText("I've paid")).toBeTruthy();
    mockToken = "tok-3";
    screen.rerender(<Page />);
    expect(screen.queryByText("I've paid")).toBeNull();
    expect(await screen.findByText("I've paid")).toBeTruthy();
  });

  it("a claim that finishes late never marks the next bill as paid", async () => {
    let finish: (answer: unknown) => void = () => undefined;
    mockClaim = new Promise((resolve) => { finish = resolve; });
    mockToken = "tok-1";
    mockBill = bill;
    render(<Page />);
    fireEvent.press(await screen.findByText("I've paid"));
    mockToken = "tok-4";
    screen.rerender(<Page />);
    expect(await screen.findByText("I've paid")).toBeTruthy();
    await act(async () => finish({ ok: true, json: async () => ({ paid_claimed_at: "2026-12-02T02:00:00Z" }) }));
    expect(screen.getByText("I've paid")).toBeTruthy();
    expect(screen.queryByText(/You've told us this is paid/)).toBeNull();
  });

  it("doesn't ask for the money again after the parent says they paid", async () => {
    mockBill = { ...bill, paid_claimed_at: "2026-12-02T02:00:00Z" };
    render(<Page />);
    expect(await screen.findByText(/You've told us this is paid/)).toBeTruthy();
    expect(screen.queryByText(/pay this PayNow number/)).toBeNull();
    expect(screen.getByText("+65 912345678")).toBeTruthy();
  });
});

it("a package that costs nothing gives no payment instructions", async () => {
  mockBill = { ...offer, paynow_mobile: "91234567", amount: 0, discount_amount: 120 };
  render(<PackagePage />);
  expect(await screen.findByText(/Nothing to pay/)).toBeTruthy();
  expect(screen.queryByText(/pay this PayNow number/)).toBeNull();
});

it("a free package never asks for money, even after the school says none arrived", async () => {
  mockBill = { ...offer, paynow_mobile: "91234567", amount: 0, discount_amount: 120, payment_not_received: true };
  render(<PackagePage />);
  expect(await screen.findByText("Nothing to pay.")).toBeTruthy();
  expect(screen.queryByText(/Pay again/)).toBeNull();
});

it("a free package can still be claimed, which keeps its price if the reward expires", async () => {
  mockBill = { ...offer, paynow_mobile: "91234567", amount: 0, discount_amount: 120 };
  render(<PackagePage />);
  expect(await screen.findByText("I've paid")).toBeTruthy();
});
