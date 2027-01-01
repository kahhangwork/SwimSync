import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NO_ACCESS, type Grid } from "@/lib/permissions";

const h = vi.hoisted(() => ({
  permissions: { current: {} as object },
  calendar: vi.fn(),
  money: vi.fn(),
  unpaid: vi.fn(),
  progress: vi.fn(),
  enabled: vi.fn(),
  gaps: vi.fn(),
  holidays: vi.fn(),
  confirm: vi.fn(),
  steps: { current: {} as Record<string, unknown> },
  claims: { current: { count: 0, error: null } as object },
  unmarked: { current: 0 },
  misses: [] as object[],
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.permissions.current }));
vi.mock("./dao/coverage", () => ({
  coverageEnabled: () => h.enabled(),
  loadCoverageFamilies: (school: string) => h.gaps(school),
  holidayReviewYear: (school: string) => h.holidays(school),
  confirmIndividualPayment: (...args: unknown[]) => h.confirm(...args),
}));
vi.mock("@/lib/lessonDates", async (load) => ({ ...(await load<object>()), todayInSg: () => "2026-12-22" }));
vi.mock("@/lib/timeOfDay", () => ({ nowMinutesInSg: () => 600 }));
vi.mock("./dao/dashboard.repo", () => {
  const none = async () => ({ data: [], count: 0, error: null });
  return {
    NAMES_SHOWN: 3,
    loadCalendarData: (...args: unknown[]) => h.calendar(...args),
    fetchUnmarkedLessonCount: async () => h.unmarked.current,
    loadUnpaidFor: (...args: unknown[]) => h.unpaid(...args),
    countPendingClaims: async () => h.claims.current, loadUnassigned: none, loadOverdue: none, loadClaimedPaid: none, loadClaimedPackages: none,
    loadBillingMonthsInput: async () => [{ data: { invoice_run_day: 1 }, error: null }, ...Array(3).fill({ data: [], error: null })],
  };
});
vi.mock("./dao/dashboard.rpc", () => ({
  lastMonthCollected: (...args: unknown[]) => h.money(...args),
  progressReviewCount: () => h.progress(),
  repeatedMisses: async () => ({ data: h.misses, error: null }),
  packageMonthFunding: async () => ({ data: [], error: null }),
  studentPackageCoverage: async () => ({ data: [], error: null }),
}));
vi.mock("@/app/(admin)/settings/setup/dao/setup.repo", () =>
  Object.fromEntries(
    ["loadName", "loadPayNow", "countPayNowWaiting", "countLocations", "countClassTypes", "countCoaches", "countClasses",
      "loadClassTypeNames", "loadPricedClassTypes", "loadLevelSkills", "countPackages", "countFamilies", "loadNotUsed"]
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
    classes, sessions: [], enrolments: [], bookings: [], attendance: [], notices: [], substitutes: [], shadows: [], absences: [], holidays: [],
    classRates: classes.map((c) => ({ class_id: (c as { id: string }).id, paid_coach_id: (c as { coach_id: string }).coach_id, effective_from: "2026-01-01" })),
    coachNames: new Map([["k", "Coach Marcus"], ["m", "Coach Mei"]]), coachOptions: [],
  },
});
const READY = {
  loadName: { data: { display_name: "Bluefin" }, error: null },
  loadPayNow: { data: { paynow_uen: "2026A", paynow_mobile: null, paynow_qr_url: null }, error: null },
  loadClassTypeNames: { data: [{ id: "g", name: "Group" }], error: null },
  loadPricedClassTypes: { data: [{ id: "g" }], error: null },
  loadLevelSkills: { data: [{ label: "Starfish", tenant_level_skills: [{ id: "s" }] }], error: null },
  loadNotUsed: { data: { setup_not_used: [] }, error: null },
};

beforeEach(() => {
  h.enabled = vi.fn().mockResolvedValue(false);
  h.gaps = vi.fn().mockResolvedValue([]);
  h.holidays = vi.fn().mockResolvedValue(null);
  h.confirm = vi.fn().mockResolvedValue(undefined);
  signIn({ billing: "view", pricing: "view", packages: "view" });
  h.calendar = vi.fn().mockResolvedValue(day([]));
  h.claims.current = { count: 0, error: null };
  h.unmarked.current = 0;
  h.progress = vi.fn().mockResolvedValue({ data: 0, error: null });
  h.money = vi.fn().mockResolvedValue({ data: [{ billing_month: "2026-11", collected: 8190, billed: 9860 }], error: null });
  h.unpaid = vi.fn().mockResolvedValue({ data: [
    { parent_id: "a", net_amount: 1000 }, { parent_id: "a", net_amount: 270.1 }, { parent_id: "b", net_amount: 399.9 }, { parent_id: "c", net_amount: 0 },
  ], count: 4, error: null });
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
  expect(links[0].textContent).toContain("8:00 AM · 0 of 6 placesNo children");
  expect(h.calendar.mock.calls).toEqual([[{ from: "2026-12-22", to: "2026-12-22" }]]);
  expect(card.getByText("7 lessons, 0 swimmers")).toBeTruthy();
});

it("on an empty day, says when the next lessons are", async () => {
  const later = day([cls("sun", "09:00:00", "10:00:00", "k")]);
  h.calendar.mockImplementation(async ({ from }: { from: string }) => (from === "2026-12-22" ? day([]) : later));
  render(<DashboardPage />);
  expect(await screen.findByText("No lessons today. The next ones are on Tue 29 Dec: 1 lesson, 0 swimmers.")).toBeTruthy();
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

it("shows what was collected for the last closed month, and what is still to come from how many families", async () => {
  render(<DashboardPage />);
  const card = await screen.findByTestId("money-card");
  expect(card.textContent).toBe(
    "November moneyMonthly invoicesS$8,190.00collected of S$9,860.00 billedS$1,670.00 still to come from 2 families"
  );
  expect(h.unpaid).toHaveBeenCalledWith("2026-11");
  expect(within(card).getByRole("link").getAttribute("href")).toBe("/invoices");
});

it.each([
  ["the unpaid read failed", { data: null, count: null, error: { message: "x" } }],
  ["not every unpaid invoice came back", { data: [{ parent_id: "a", net_amount: 5 }], count: 1001, error: null }],
  ["nothing is unpaid", { data: [], count: 0, error: null }],
])("leaves the still to come line out when %s", async (_why, reply) => {
  h.unpaid.mockResolvedValue(reply);
  render(<DashboardPage />);
  expect((await screen.findByTestId("money-card")).textContent).toContain("collected of S$9,860.00 billed");
  expect(screen.queryByText(/still to come/)).toBeNull();
});

it("never asks for the money for a role without Billing", async () => {
  signIn({});
  render(<DashboardPage />);
  await settled();
  expect(h.money).not.toHaveBeenCalled();
  expect(h.unpaid).not.toHaveBeenCalled();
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

it("shows the setup card with what is left, and drops it when all ten are done or not used", async () => {
  h.steps.current = { ...READY, countCoaches: { count: 0, error: null }, countClasses: { count: null, error: { message: "x" } } };
  const first = render(<DashboardPage />);
  const card = await screen.findByTestId("setup-card");
  expect(card.textContent).toContain("Setup: 8 of 10 done");
  expect(card.textContent).toContain("Left to do: Coaches");
  expect(card.textContent).toContain("Could not check: Classes.");
  expect(within(card).getByRole("link", { name: "Finish setup" }).getAttribute("href")).toBe("/settings/setup");
  first.unmount();

  h.steps.current = { ...READY, countPackages: { count: 0, error: null } };
  const second = render(<DashboardPage />);
  expect((await screen.findByTestId("setup-card")).textContent).toContain("Setup: 9 of 10 doneLeft to do: Packages for sale");
  second.unmount();

  h.steps.current = { ...h.steps.current, loadNotUsed: { data: { setup_not_used: ["packages"] }, error: null } };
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

const parentRequest = { count: 1, error: null };
const todoTitles = () => screen.queryAllByTestId(/^todo-(?!card)/).map((row) => row.querySelector("p")!.textContent);

it("ends the to-do list with the progress updates to check", async () => {
  h.claims.current = parentRequest;
  h.progress.mockResolvedValue({ data: 2, error: null });
  render(<DashboardPage />);
  await settled();
  expect(todoTitles()).toEqual(["Billing needs you", "Parent request", "Progress updates to check"]);
  expect(screen.getByRole("link", { name: "Review: Progress updates to check" }).getAttribute("href")).toBe("/progress");
});

it.each([
  ["answers with an error", () => h.progress.mockResolvedValue({ data: null, error: { message: "x" } })],
  ["throws", () => h.progress.mockRejectedValue(new Error("offline"))],
])("when the progress count %s, every other line still shows and the card says what is missing", async (_how, breakIt) => {
  h.claims.current = parentRequest;
  breakIt();
  render(<DashboardPage />);
  await settled();
  expect(todoTitles()).toEqual(["Billing needs you", "Parent request"]);
  expect(within(screen.getByTestId("todo-card")).getByRole("alert").textContent).toBe("Could not check: progress updates. Reload to try again.");
});

const never = () => new Promise<never>(() => {});
const todoCard = () => within(screen.getByTestId("todo-card"));

it("checks only editable areas after activation and links to this year's holiday review", async () => {
  h.enabled.mockResolvedValue(true);
  h.holidays.mockResolvedValue(2027);
  render(<DashboardPage />);
  const line = await screen.findByTestId("todo-holidays");
  expect(line.textContent).toContain("2027");
  expect(within(line).getByRole("link").getAttribute("href")).toBe("/holidays");
  expect(h.holidays).toHaveBeenCalledWith("t1");
  expect(h.gaps).not.toHaveBeenCalled();
  h.holidays.mockResolvedValue(null);
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(screen.queryByTestId("todo-holidays")).toBeNull());
});

it("shows other tasks if the switch fails and never fetches new data when disabled", async () => {
  h.unmarked.current = 1;
  h.enabled.mockRejectedValueOnce(new Error("offline"));
  render(<DashboardPage />);
  await screen.findByText("Lesson needs marking");
  expect((await todoCard().findByRole("alert")).textContent).toContain("holiday review");
  fireEvent(document, new Event("visibilitychange"));
  await waitFor(() => expect(todoCard().queryByRole("alert")).toBeNull());
  expect(h.holidays).not.toHaveBeenCalled();
  expect(h.gaps).not.toHaveBeenCalled();
});

it("discards a late family response after edit access is lost", async () => {
  signIn({ packages: "edit", operations: "view" });
  h.enabled.mockResolvedValue(true);
  let finish = (_: object[]) => {};
  h.gaps.mockReturnValueOnce(new Promise<object[]>(resolve => { finish = resolve; }));
  const page = render(<DashboardPage />);
  await screen.findByText("Still checking package coverage…");
  expect(h.gaps).toHaveBeenCalledTimes(1);
  signIn({ packages: "view", operations: "view" });
  page.rerender(<DashboardPage />);
  await act(async () => finish([{ id: "parent", name: "Private family", gaps: [] }]));
  expect(screen.queryByTestId("todo-coverage")).toBeNull();
  expect(h.gaps).toHaveBeenCalledTimes(1);
  expect(h.holidays).not.toHaveBeenCalled();
});

it("a stalled family read leaves the annual reminder and other work visible", async () => {
  signIn({ packages: "edit" });
  h.enabled.mockResolvedValue(true);
  h.gaps.mockReturnValue(never());
  h.holidays.mockResolvedValue(2027);
  h.unmarked.current = 2;
  render(<DashboardPage />);
  await screen.findByText("Still checking package coverage…");
  expect(todoTitles()).toEqual(["Lessons need marking", "Review school holidays"]);
});

const currentGap = { student_id: "kid", child: "Ava", title: "Dolphins", class_id: "class", held: "pack",
  category_id: "type", category: "Group", next_day: "2027-01-09" };
const original = { id: "parent", name: "Family A", phone: null, email: "family@example.test", gaps: [currentGap] };

async function openChoice() {
  signIn({ packages: "edit", operations: "view" });
  h.enabled.mockResolvedValue(true);
  h.gaps.mockResolvedValueOnce([original]);
  const page = render(<DashboardPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Follow up" }));
  fireEvent.click(screen.getByRole("button", { name: /pay per lesson/i }));
  expect(screen.getByRole("button", { name: "Confirm choice" }).hasAttribute("disabled")).toBe(false);
  return page;
}

it("keeps the dialog and choice when returning from contact but waits for the latest gap", async () => {
  await openChoice();
  let reply = (_: object[]) => {};
  h.gaps.mockReturnValueOnce(new Promise<object[]>(resolve => { reply = resolve; }));
  fireEvent(document, new Event("visibilitychange"));
  await screen.findByText(/Still checking package coverage/);
  const waiting = screen.getByRole("button", { name: "Confirm choice" });
  expect(waiting.hasAttribute("disabled")).toBe(true);
  fireEvent.click(waiting);
  expect(h.confirm).not.toHaveBeenCalled();
  const refreshed = { ...currentGap, next_day: "2027-01-16" };
  await act(async () => reply([{ ...original, gaps: [refreshed] }]));
  const ready = screen.getByRole("button", { name: "Confirm choice" });
  expect(ready.hasAttribute("disabled")).toBe(false);
  fireEvent.click(ready);
  await waitFor(() => expect(h.confirm).toHaveBeenCalledWith("t1", refreshed));
});

it("discards old contacts and confirmation when rechecking the list fails", async () => {
  await openChoice();
  h.gaps.mockRejectedValueOnce(new Error("Private detail"));
  fireEvent(document, new Event("visibilitychange"));
  expect((await todoCard().findByRole("alert")).textContent).toContain("package coverage");
  expect(screen.queryByText("Family A")).toBeNull();
  expect(screen.queryByRole("button", { name: "Confirm choice" })).toBeNull();
  expect(h.confirm).not.toHaveBeenCalled();
});

it.each(["school", "permission"])("drops an open family dialog on a %s change", async change => {
  const page = await openChoice();
  h.gaps.mockReturnValue(never());
  if (change === "school") h.permissions.current = { ...h.permissions.current, tenantId: "other" };
  else signIn({ packages: "view", operations: "view" });
  page.rerender(<DashboardPage />);
  expect(screen.queryByText("Family A")).toBeNull();
  expect(screen.queryByRole("link", { name: "Email" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Confirm choice" })).toBeNull();
});

it("checks coverage first and refreshes it after confirming one child's payment choice", async () => {
  signIn({ packages: "edit", operations: "view" });
  h.unmarked.current = 2;
  h.enabled.mockResolvedValue(true);
  const gap = { student_id: "kid", child: "Ava", title: "Dolphins", class_id: "class", held: "pack",
    category_id: "type", category: "Group", next_day: "2027-01-09" };
  h.gaps.mockResolvedValueOnce([{ id: "parent", name: "Family A", phone: null, email: null, gaps: [gap] }]);
  render(<DashboardPage />);
  const first = await screen.findByTestId("todo-coverage");
  expect(todoTitles()[0]).toBe("Family without package coverage");
  expect(h.holidays).not.toHaveBeenCalled();
  fireEvent.click(within(first).getByRole("button", { name: "Follow up" }));
  fireEvent.click(screen.getByRole("button", { name: /pay per lesson/i }));
  expect(h.confirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm choice" }));
  await waitFor(() => expect(h.confirm).toHaveBeenCalledWith("t1", gap));
  await waitFor(() => expect(screen.queryByTestId("todo-coverage")).toBeNull());
  expect(h.gaps).toHaveBeenCalledTimes(2);
});

it("a progress count that never answers still shows the marking and billing lines, and says it is being checked", async () => {
  h.unmarked.current = 3;
  h.progress.mockReturnValue(never());
  render(<DashboardPage />);
  await settled();
  expect(todoTitles()).toEqual(["Lessons need marking", "Billing needs you"]);
  expect(todoCard().getByRole("status").textContent).toBe("Still checking progress updates…");
  expect(todoCard().queryByRole("alert")).toBeNull();
});

it("with nothing else waiting, an unanswered progress count never reads as up to date", async () => {
  signIn({});
  let answer = (_: unknown) => {};
  h.progress.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  render(<DashboardPage />);
  await settled();
  expect(todoCard().queryByText(/up to date/)).toBeNull();
  expect(todoCard().getByText("Still checking progress updates…")).toBeTruthy();
  await act(async () => answer({ data: 0, error: null }));
  expect(todoCard().getByText(/up to date/)).toBeTruthy();
  expect(todoCard().queryByText(/Still checking/)).toBeNull();
});

it("a late progress answer from an older load never replaces a newer one", async () => {
  let late = (_: unknown) => {};
  h.progress.mockReturnValueOnce(new Promise((resolve) => { late = resolve; })).mockResolvedValue({ data: 1, error: null });
  render(<DashboardPage />);
  await settled();
  fireEvent(document, new Event("visibilitychange"));
  await screen.findByText("Progress update to check");
  await act(async () => late({ data: 9, error: null }));
  expect(screen.getByText("Progress update to check")).toBeTruthy();
  expect(screen.queryByText("Progress updates to check")).toBeNull();
});

it("a refresh that has not answered yet keeps the last count, and says it is being checked", async () => {
  h.progress.mockResolvedValueOnce({ data: 2, error: null }).mockReturnValue(never());
  render(<DashboardPage />);
  await screen.findByText("Progress updates to check");
  expect(todoCard().queryByText(/Still checking/)).toBeNull();
  fireEvent(document, new Event("visibilitychange"));
  await todoCard().findByText("Still checking progress updates…");
  expect(screen.getByText("Progress updates to check")).toBeTruthy();
});
