import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const repo = vi.hoisted(() => ({ loadReferralSettings: vi.fn(), saveReferralSettings: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: { packages: "edit" } } }),
}));
vi.mock("../dao/referralSettings.repo", () => repo);

import { ReferralSettingsForm } from "./ReferralSettingsForm";

const now = { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10, referral_reward_expiry_days: 30 };

it("sends all four settings in one write", async () => {
  const next = { ...now, referral_discount_type: "amount", referral_discount_value: 120 };
  repo.loadReferralSettings.mockResolvedValue({ data: now, error: null });
  repo.saveReferralSettings.mockResolvedValue({ data: next, error: null, status: 200 });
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
