import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const level = vi.hoisted(() => ({ wages: "edit" }));
const repo = vi.hoisted(() => ({ loadCoachPaySettings: vi.fn(), saveCoachPaySettings: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: { wages: level.wages } } }),
}));
vi.mock("../dao/coachPaySettings.repo", () => repo);
const rain = vi.hoisted(() => ({ loadRainPay: vi.fn(), setRainPay: vi.fn() }));
vi.mock("../dao/rainPay.repo", () => rain);
vi.mock("@/lib/lessonDates", async (original) => ({ ...(await original<object>()), todayInSg: () => "2026-12-24" }));

import { CoachPayForm } from "./CoachPayForm";

beforeEach(() => {
  vi.resetAllMocks();
  level.wages = "edit";
  rain.loadRainPay.mockResolvedValue({ data: [{ effective_from: "2000-01-01", pays_coach: true }], error: null });
});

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
  expect(screen.getByText(/the coach is asked if they were there/)).toBeTruthy();
  expect(screen.getByText(/asked about lessons from 1 Jan 2027/)).toBeTruthy();
  expect(screen.getByText(/The replaced coach receives no pay for that lesson/)).toBeTruthy();
});

it("rain pay changes from the day picked, over the value it had that day", async () => {
  repo.loadCoachPaySettings.mockResolvedValue({ data: { rain_pays_coach: true, wage_run_day: 15 }, error: null });
  rain.loadRainPay.mockResolvedValue({ data: [{ effective_from: "2000-01-01", pays_coach: true }], error: null });
  rain.setRainPay.mockResolvedValue({ data: null, error: null });
  render(<CoachPayForm />);
  await act(async () => {});
  const row = screen.getByRole("region", { name: "Pay coaches for lessons cancelled by rain" });
  expect(row.textContent).toMatch(/Yes/);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Change rain pay" })); });
  expect(screen.getByText(/On 24 Dec 2026 it is Yes\. Your change covers every lesson from that day on/)).toBeTruthy();
  const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save rain pay" });
  for (const [picked, blocked] of [["", true], ["yes", true], ["no", false]] as const) {
    fireEvent.change(screen.getByLabelText("Pay for rain"), { target: { value: picked } });
    expect(save.disabled).toBe(blocked);
  }
  fireEvent.change(screen.getByLabelText("Starting from"), { target: { value: "2026-12-05" } });
  await act(async () => { fireEvent.click(save); });
  expect(rain.setRainPay.mock.calls).toEqual([[{ p_tenant_id: "t1", p_pays: false, p_from: "2026-12-05", p_expected: true, p_until: "infinity" }]]);
  expect(screen.getAllByRole("status").map((s) => s.textContent)).toContain(
    "Saved: No from 5 Dec 2026. If coach pay was already calculated for these lessons, calculate it again.");
  expect(screen.getByTestId("settings-example").textContent).toMatch(/cancelled by rain pays the coach nothing/);
  expect(repo.saveCoachPaySettings).not.toHaveBeenCalled();
});

it("a role that only sees coach pay cannot change rain pay", async () => {
  level.wages = "view";
  repo.loadCoachPaySettings.mockResolvedValue({ data: { rain_pays_coach: true, wage_run_day: 15 }, error: null });
  render(<CoachPayForm />);
  await act(async () => {});
  expect(screen.getByRole("region", { name: "Pay coaches for lessons cancelled by rain" }).textContent).toMatch(/Yes$/);
  expect(screen.queryByRole("button", { name: "Change rain pay" })).toBeNull();
});

it.each(["edit", "view"])("shows the rule in force today and the coming one, not the saved column (Wages %s)", async (wages) => {
  level.wages = wages;
  repo.loadCoachPaySettings.mockResolvedValue({ data: { rain_pays_coach: false, wage_run_day: 15 }, error: null });
  rain.loadRainPay.mockResolvedValue({ data: [{ effective_from: "2000-01-01", pays_coach: true }, { effective_from: "2027-01-01", pays_coach: false }], error: null });
  render(<CoachPayForm />);
  await act(async () => {});
  const row = screen.getByRole("region", { name: "Pay coaches for lessons cancelled by rain" });
  expect(row.textContent).toMatch(/Yes/);
  expect(row.textContent).toMatch(/Changes to No on 1 Jan 2027\./);
  expect(screen.getByTestId("settings-example").textContent).toMatch(/cancelled by rain pays the coach as normal/);
});
