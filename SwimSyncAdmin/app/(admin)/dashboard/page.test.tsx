import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NO_ACCESS, type Grid } from "@/lib/permissions";

const h = vi.hoisted(() => ({
  permissions: { current: {} as object },
  calendar: vi.fn(),
  money: vi.fn(),
  steps: { current: {} as Record<string, unknown> },
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.permissions.current }));
vi.mock("@/lib/lessonDates", async (load) => ({ ...(await load<object>()), todayInSg: () => "2026-12-22" }));
vi.mock("@/lib/timeOfDay", () => ({ nowMinutesInSg: () => 600 }));
vi.mock("./dao/dashboard.repo", () => {
  const none = async () => ({ data: [], count: 0, error: null });
  return {
    loadCalendarData: (...args: unknown[]) => h.calendar(...args),
    fetchUnmarkedLessonCount: async () => 0,
    countPendingClaims: none, loadUnassigned: none, loadOverdue: none, loadClaimedPaid: none,
    loadBillingMonthsInput: async () => [{ data: { invoice_run_day: 1 }, error: null }, ...Array(3).fill({ data: [], error: null })],
  };
});
vi.mock("./dao/dashboard.rpc", () => ({
  lastMonthCollected: (...args: unknown[]) => h.money(...args),
  packageMonthFunding: async () => ({ data: [], error: null }),
  studentPackageCoverage: async () => ({ data: [], error: null }),
}));
vi.mock("@/app/(admin)/settings/setup/dao/setup.repo", () =>
  Object.fromEntries(
    ["loadName", "loadPayNow", "countLocations", "countClassTypes", "countCoaches", "countClasses",
      "countPricedClassTypes", "countLevels", "countPackages", "countFamilies"]
      .map((name) => [name, async () => h.steps.current[name] ?? { count: 2, error: null }])
  ));

import DashboardPage from "./page";

const settled = () => waitFor(() => expect(screen.queryByText(/^(Checking|Loading)…$/)).toBeNull());
const signIn = (levels: Partial<Grid>) => {
  h.permissions.current = { status: "ready", tenantId: "t1", perms: { levels: { ...NO_ACCESS, operations: "edit", ...levels } } };
};
const cls = (id: string, start: string, end: string, coach_id: string) => ({
  id, title: `Class ${id}`, day_of_week: "tuesday", start_time: start, end_time: end, location_name: "Bishan", coach_id,
  colour: "teal", capacity: 6, category_default_capacity: null, is_active: true, deactivated_at: null,
});
const day = (classes: object[]) => ({
  ok: true,
  data: {
    classes, sessions: [], enrolments: [], bookings: [], attendance: [], substitutes: [], shadows: [], absences: [], holidays: [],
    classRates: classes.map((c) => ({ class_id: (c as { id: string }).id, paid_coach_id: (c as { coach_id: string }).coach_id, effective_from: "2026-01-01" })),
    coachNames: new Map([["k", "Coach Marcus"], ["m", "Coach Mei"]]), coachOptions: [],
  },
});
const READY = {
  loadName: { data: { display_name: "Bluefin" }, error: null },
  loadPayNow: { data: { paynow_uen: "2026A", paynow_mobile: null, paynow_qr_url: null }, error: null },
};

beforeEach(() => {
  signIn({ billing: "view" });
  h.calendar = vi.fn().mockResolvedValue(day([]));
  h.money = vi.fn().mockResolvedValue({ data: [{ billing_month: "2026-11", collected: 8190, billed: 9860 }], error: null });
  h.steps.current = { ...READY };
});

it("shows all of today's lessons by coach, each opening its own lesson", async () => {
  const starts = ["08", "09", "10", "11", "14", "15", "16"];
  h.calendar.mockResolvedValue(day(starts.map((hour, i) => cls(`c${hour}`, `${hour}:00:00`, `${hour}:45:00`, i % 2 ? "m" : "k"))));
  render(<DashboardPage />);
  const lanes = await screen.findAllByTestId("today-lane");
  expect(lanes.map((lane) => within(lane).getByRole("heading").textContent)).toEqual(["Coach Marcus", "Coach Mei"]);
  const card = within(screen.getByTestId("today-card"));
  const links = card.getAllByRole("link").filter((a) => a.getAttribute("href")?.startsWith("/lessons/"));
  expect(links).toHaveLength(7);
  expect(links[0].getAttribute("href")).toBe("/lessons/c08/2026-12-22");
  expect(links[0].textContent).toContain("8:00 AM · 0 childrenNo children");
  expect(h.calendar.mock.calls).toEqual([[{ from: "2026-12-22", to: "2026-12-22" }]]);
});

it("keeps an empty day apart from a failed read", async () => {
  const first = render(<DashboardPage />);
  await screen.findByText("No lessons today.");
  first.unmount();
  h.calendar.mockResolvedValue({ ok: false, error: "offline" });
  render(<DashboardPage />);
  await screen.findByText(/Could not load today.s lessons/);
  expect(screen.queryByText("No lessons today.")).toBeNull();
});

it("shows what was collected for the last closed month, and nothing about what is owed", async () => {
  render(<DashboardPage />);
  const card = await screen.findByTestId("money-card");
  expect(card.textContent).toContain("November moneyS$8,190.00collected of S$9,860.00 billed");
  expect(within(card).getByRole("link").getAttribute("href")).toBe("/invoices");
  expect(document.body.textContent).not.toMatch(/still to come|owe/);
});

it("never asks for the money for a role without Billing", async () => {
  signIn({});
  render(<DashboardPage />);
  await settled();
  expect(h.money).not.toHaveBeenCalled();
  expect(screen.queryByTestId("money-card")).toBeNull();
});

it("says the money failed to load, without an amount", async () => {
  h.money.mockResolvedValue({ data: null, error: { message: "x" } });
  render(<DashboardPage />);
  await screen.findByText(/Could not load the money collected/);
  expect(document.body.textContent).not.toContain("S$");
});

it("shows no money card when no month was ever closed", async () => {
  h.money.mockResolvedValue({ data: [], error: null });
  render(<DashboardPage />);
  await settled();
  await waitFor(() => expect(h.money).toHaveBeenCalled());
  expect(screen.queryByTestId("money-card")).toBeNull();
});

it("shows the setup card with what is left, and drops it when six are done", async () => {
  h.steps.current = { ...READY, countCoaches: { count: 0, error: null }, countClasses: { count: null, error: { message: "x" } } };
  const first = render(<DashboardPage />);
  const card = await screen.findByTestId("setup-card");
  expect(card.textContent).toContain("Setup: 4 of 6 done");
  expect(card.textContent).toContain("Left to do: Coaches");
  expect(card.textContent).toContain("Could not check: Classes.");
  expect(within(card).getByRole("link", { name: "Finish setup" }).getAttribute("href")).toBe("/settings/setup");
  first.unmount();

  h.steps.current = { ...READY };
  render(<DashboardPage />);
  await settled();
  await screen.findByTestId("money-card");
  expect(screen.queryByTestId("setup-card")).toBeNull();
});

it("checks the setup steps again on coming back to the tab", async () => {
  h.steps.current = { ...READY, countCoaches: { count: 0, error: null } };
  render(<DashboardPage />);
  await screen.findByTestId("setup-card");
  h.steps.current = { ...READY };
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(screen.queryByTestId("setup-card")).toBeNull());
});

it("no longer holds the join code or the six numbers", async () => {
  render(<DashboardPage />);
  await settled();
  expect(screen.queryByText(/join code/i)).toBeNull();
  expect(screen.queryByText(/Active students/)).toBeNull();
});
