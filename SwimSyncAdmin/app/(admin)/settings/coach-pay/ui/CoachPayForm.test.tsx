import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const repo = vi.hoisted(() => ({ loadCoachPaySettings: vi.fn(), saveCoachPaySettings: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: { wages: "edit" } } }),
}));
vi.mock("../dao/coachPaySettings.repo", () => repo);

import { CoachPayForm } from "./CoachPayForm";

it("saves only the pay day when only the pay day changed", async () => {
  repo.loadCoachPaySettings.mockResolvedValue({ data: { rain_pays_coach: false, wage_run_day: 15 }, error: null });
  repo.saveCoachPaySettings.mockResolvedValue({ data: { rain_pays_coach: false, wage_run_day: 20 }, error: null, status: 200 });
  render(<CoachPayForm />);
  await act(async () => {});
  fireEvent.change(screen.getByLabelText("Pay coaches on day"), { target: { value: "20" } });
  expect(screen.getByTestId("settings-example").textContent).toMatch(/pay is due on 20 /);
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByText("Saved");
  expect(repo.saveCoachPaySettings.mock.calls).toEqual([["t1", { wage_run_day: 20 }, { wage_run_day: 15 }]]);
});

it("keeps the rules about who is paid in view", async () => {
  repo.loadCoachPaySettings.mockResolvedValue({ data: { rain_pays_coach: false, wage_run_day: 15 }, error: null });
  render(<CoachPayForm />);
  await act(async () => {});
  expect(screen.getByText(/They earn no pay if everyone is absent or the coach cancels/)).toBeTruthy();
  expect(screen.getByText(/The replaced coach receives no pay for that lesson/)).toBeTruthy();
});
