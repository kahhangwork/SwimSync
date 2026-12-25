import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const repo = vi.hoisted(() => ({ loadReferralSettings: vi.fn(), saveReferralSettings: vi.fn() }));
const levels = vi.hoisted(() => ({ now: {} as Record<string, string> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: levels.now } }),
}));
vi.mock("../dao/referralSettings.repo", () => repo);

import { ReferralSettingsForm } from "./ReferralSettingsForm";

const now = { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10, referral_reward_expiry_days: 30 };
const off = { referral_invoice_enabled: false, referral_invoice_discount_type: null, referral_invoice_discount_value: null };

beforeEach(() => {
  vi.clearAllMocks();
  levels.now = { packages: "edit", billing: "edit" };
});

it("sends the four package settings in one write", async () => {
  const next = { ...now, referral_discount_type: "amount", referral_discount_value: 120 };
  repo.loadReferralSettings.mockResolvedValue({ data: { ...now, ...off }, error: null });
  repo.saveReferralSettings.mockResolvedValue({ data: { ...next, ...off }, error: null, status: 200 });
  render(<ReferralSettingsForm />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText("Discount"), { target: { value: "120" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await act(async () => {});
  expect(screen.getByRole("alert").textContent).toBe("A percent discount can't be more than 100.");
  expect(repo.saveReferralSettings).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Discount type"), { target: { value: "amount" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByText("Saved");
  expect(repo.saveReferralSettings.mock.calls).toEqual([["t1", next, now]]);
});

it("turns on monthly invoices as a write of its own", async () => {
  const next = { referral_invoice_enabled: true, referral_invoice_discount_type: "amount", referral_invoice_discount_value: 15 };
  repo.loadReferralSettings.mockResolvedValue({ data: { ...now, ...off }, error: null });
  repo.saveReferralSettings.mockResolvedValue({ data: { ...now, ...next }, error: null, status: 200 });
  render(<ReferralSettingsForm />);
  await act(async () => {});
  fireEvent.click(screen.getByLabelText("Discount monthly invoices"));
  fireEvent.change(screen.getByLabelText("Monthly invoice discount type"), { target: { value: "amount" } });
  fireEvent.change(screen.getByLabelText("Monthly invoice discount"), { target: { value: "15" } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByText("Saved");
  expect(repo.saveReferralSettings.mock.calls).toEqual([["t1", next, off]]);
});

it("a packages-only login can change packages but not monthly invoices, and is told why", async () => {
  levels.now = { packages: "edit", billing: "view" };
  repo.loadReferralSettings.mockResolvedValue({ data: { ...now, ...off }, error: null });
  render(<ReferralSettingsForm />);
  await act(async () => {});
  const disabled = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).disabled;
  expect(["Discount", "Discount monthly invoices", "Monthly invoice discount type", "Monthly invoice discount"].map(disabled)).toEqual([false, true, true, true]);
  expect(screen.getByText(/needs Edit on both/)).toBeTruthy();
});
