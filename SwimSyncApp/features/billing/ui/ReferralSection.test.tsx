import React from "react";
import { Linking } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { ReferralSection } from "./ReferralSection";
import { fetchReferralMemberships, fetchReferralRewards } from "../dao/billing.repo";
import { fetchMyReferrals } from "../dao/billing.rpc";

jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null, Feather: () => null }));
jest.mock("../dao/billing.repo", () => ({ fetchReferralMemberships: jest.fn(), fetchReferralRewards: jest.fn() }));
jest.mock("../dao/billing.rpc", () => ({ fetchMyReferrals: jest.fn() }));

const membership = (tenant: string, name: string, code: string | null) => ({
  id: `m-${tenant}`, tenant_id: tenant, referral_code: code, referral_code_disabled_at: null, tenants: { display_name: name },
});

async function open(memberships: unknown[]) {
  jest.mocked(fetchReferralMemberships).mockResolvedValue({ data: memberships } as never);
  jest.mocked(fetchReferralRewards).mockResolvedValue({ data: [{ tenant_id: "a", status: "available" }] } as never);
  jest.mocked(fetchMyReferrals).mockResolvedValue({
    data: [{ tenant_id: "b", business_name: "Coach B", referee_first_name: "Mia", status: "converted" }],
  } as never);
  render(<ReferralSection />);
  await act(async () => {});
}

it("shows one card per business that has a code, each with its own code, and none for a business without one", async () => {
  await open([membership("a", "School A", "REF-AAAAA"), membership("b", "Coach B", "REF-BBBBB"), membership("c", "No code yet", null)]);
  expect(screen.getAllByText(/^REF-/).map((code) => code.props.children)).toEqual(["REF-AAAAA", "REF-BBBBB"]);
  expect(screen.getByText("School A")).toBeTruthy();
  expect(screen.getByText("Coach B")).toBeTruthy();
  expect(screen.queryByText("No code yet")).toBeNull();
});

it("keeps rewards and referred friends on the card of the business they belong to", async () => {
  await open([membership("a", "School A", "REF-AAAAA"), membership("b", "Coach B", "REF-BBBBB")]);
  const [schoolA, coachB] = JSON.stringify(screen.toJSON()).split("Coach B");
  expect(schoolA).toMatch(/1 reward waiting/);
  expect(schoolA).not.toMatch(/Mia/);
  expect(coachB).toMatch(/Refer a friend to earn/);
  expect(coachB).not.toMatch(/reward waiting/);
  expect(coachB).toMatch(/Mia/);
});

it("shares the code of the card that was pressed", async () => {
  const link = jest.spyOn(Linking, "openURL").mockResolvedValue(undefined);
  await open([membership("a", "School A", "REF-AAAAA"), membership("b", "Coach B", "REF-BBBBB")]);
  const buttons = screen.getAllByText("Share");
  expect(buttons).toHaveLength(2);
  buttons.forEach((button) => fireEvent.press(button));
  const [first, second] = link.mock.calls.map(([url]) => decodeURIComponent(url));
  expect(first).toMatch(/School A.*REF-AAAAA/);
  expect(second).toMatch(/Coach B.*REF-BBBBB/);
});

it("shows nothing when no business has a code", async () => {
  await open([membership("c", "No code yet", null)]);
  expect(screen.toJSON()).toBeNull();
});
