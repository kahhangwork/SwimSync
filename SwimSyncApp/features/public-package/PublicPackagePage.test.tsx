import React from "react";
import { Image } from "react-native";
import { render, screen } from "@testing-library/react-native";
import type { PublicPackage } from "./types";

const QR = "data:image/png;base64,PAYABLE";

let mockPkg: PublicPackage;
jest.mock("./domain/usePublicPackage", () => ({
  usePublicPackage: () => ({
    state: "ready",
    pkg: mockPkg,
    qrDataUrl: "data:image/png;base64,PAYABLE",
    saveQr: jest.fn(),
    claiming: false,
    claimPaid: jest.fn(),
  }),
}));
jest.mock("@/store/useAppStore", () => ({
  useAppStore: (sel: (s: object) => unknown) => sel({ session: null }),
}));
jest.mock("expo-router", () => {
  const { Text } = require("react-native");
  return { Link: ({ children }: { children: React.ReactNode }) => <Text>{children}</Text> };
});

import PublicPackagePage from "@/app/package/[token]";

const base: PublicPackage = {
  business_name: "Coach",
  paynow_uen: "201912345A",
  paynow_mobile: null,
  reference: "PKG-2026-0009",
  amount: 320,
  total_value: 320,
  discount_amount: 0,
  package_name: "10 lessons",
  lesson_count: 10,
  rate: 32,
  start_date: null,
  valid_until_preview: null, no_expiry: false,
  status: "pending",
  paid_claimed_at: null,
};

function payableQrs() {
  return screen.UNSAFE_queryAllByType(Image).filter((i) => (i.props.source as { uri?: string })?.uri === QR);
}

describe("public package page: payable only while pending", () => {
  it("a pending offer shows the QR and I've paid", () => {
    mockPkg = { ...base, status: "pending" };
    render(<PublicPackagePage />);
    expect(payableQrs()).toHaveLength(1);
    expect(screen.getByText("I've paid")).toBeTruthy();
  });

  it.each(["superseded", "expired", "cancelled"])(
    "a non-pending offer (%s) shows no QR and no I've paid",
    (status) => {
      mockPkg = { ...base, status };
      render(<PublicPackagePage />);
      expect(screen.getByText(/no longer available/)).toBeTruthy();
      expect(payableQrs()).toHaveLength(0);
      expect(screen.queryByText("Save QR image")).toBeNull();
      expect(screen.queryByText("I've paid")).toBeNull();
    }
  );

  it("an active offer shows no QR and no I've paid", () => {
    mockPkg = { ...base, status: "active" };
    render(<PublicPackagePage />);
    expect(screen.getByText("Active — thank you!")).toBeTruthy();
    expect(payableQrs()).toHaveLength(0);
    expect(screen.queryByText("I've paid")).toBeNull();
  });
});
