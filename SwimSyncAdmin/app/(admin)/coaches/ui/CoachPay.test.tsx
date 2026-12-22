import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CoachesPage from "../page";

const { repo, access } = vi.hoisted(() => ({
  repo: { fetchCoachPage: vi.fn(), fetchCoachChoices: vi.fn(), loadCoachRates: vi.fn(), insertCoachRate: vi.fn(),
    canStillViewPay: vi.fn() },
  access: { status: "ready", tenantId: "t1", perms: { levels: {} as Record<string, string> } },
}));
vi.mock("../dao/coaches.api", () => ({}));
vi.mock("../dao/coaches.repo", () => repo);
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => access }));

const coach = (id: string, name: string, disabled_at: string | null = null) =>
  ({ id, profile_id: "p" + id, full_name: name, email: "—", phone: null, class_titles: [], disabled_at });
const rate = (coach_id: string, amount: number, role = "main", effective_from = "2000-01-01") =>
  ({ id: coach_id + role + effective_from, coach_id, amount, unit_minutes: 60, effective_from, role });
const rows = [coach("a", "Ann"), coach("b", "Ben"), coach("c", "Cy", "2026-01-01")];
const page = { total: 3, scopeTotal: 3, revision: "a".repeat(64), offset: 0, rows };
const rates = [rate("a", 40), rate("a", 15, "shadow", "2026-02-01"), rate("c", 20)];
const ok = (data: unknown[]) => ({ data, error: null });

const as = (operations: string, wages: string) => { access.perms = { levels: { operations, wages } }; };
const cells = (name: string) => within(screen.getByText(name).closest("tr")!).getAllByRole("cell").map(c => c.textContent);
const headers = () => screen.getAllByRole("columnheader").map(h => h.textContent);
const menu = (name: string) =>
  fireEvent.click(within(screen.getByText(name).closest("tr")!).getByRole("button", { name: "More actions" }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const button = (name: string) => screen.queryByRole("button", { name });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function open(name: string, action: string) {
  render(<CoachesPage />);
  await screen.findByText("Not on payroll");
  menu(name);
  click(action);
}

beforeEach(() => {
  vi.resetAllMocks();
  access.status = "ready";
  as("edit", "edit");
  repo.fetchCoachPage.mockResolvedValue(page);
  repo.loadCoachRates.mockResolvedValue(ok(rates));
  repo.insertCoachRate.mockResolvedValue({ status: 201, error: null });
  repo.canStillViewPay.mockResolvedValue(true);
});

describe("RISK 7: pay follows the Wages permission, not the Coaches one", () => {
  it("front desk sees no pay and no rate is ever read", async () => {
    as("edit", "none");
    render(<CoachesPage />);
    await screen.findByText("Ben");
    expect(headers()).toEqual(["Name", "Email", "Phone", "Classes", "Actions"]);
    expect(cells("Ben")).toHaveLength(5);
    menu("Ben");
    expect(button("Disable")).toBeTruthy();
    expect(button("Set a rate")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Not on payroll|rate|S\$/i);
    expect(repo.loadCoachRates).not.toHaveBeenCalled();
  });

  it("edit coaches with view-only Wages sees rates but cannot change one", async () => {
    as("edit", "view");
    render(<CoachesPage />);
    await screen.findByText("Not on payroll");
    expect(headers()).toEqual(
      ["Name", "Email", "Phone", "Classes", "Current rate", "In effect from", "Shadow rate", "Actions"]);
    expect(cells("Ann").slice(4, 7)).toEqual(["S$40.00 per 60 min", "From the start", "S$15.00 per 60 min"]);
    expect(cells("Ben").slice(4, 7)).toEqual(["Not on payroll", "—", "—"]);
    for (const label of ["Current rate", "In effect from", "Shadow rate"]) expect(button(label)).toBeNull();
    expect(repo.loadCoachRates.mock.calls).toEqual([[["a", "b", "c"]]]);
    menu("Ann");
    expect(button("Disable")).toBeTruthy();
    expect(button("Change rate")).toBeNull();
    expect(within(screen.getByText("Cy").closest("tr")!).queryByRole("button", { name: "More actions" })).toBeNull();
  });

  it("view-only coaches with edit Wages can change a rate", async () => {
    as("view", "edit");
    await open("Ann", "Change rate");
    type("From", "2026-12-01");
    click("Save");
    await screen.findByText("Rate saved.");
    expect(repo.insertCoachRate).toHaveBeenCalledOnce();
  });

  it("reads nothing while permissions load, then reads once they are known", async () => {
    access.status = "loading";
    const { rerender } = render(<CoachesPage />);
    await screen.findByText("Ben");
    expect(headers()).toHaveLength(5);
    expect(repo.loadCoachRates).not.toHaveBeenCalled();
    access.status = "ready";
    rerender(<CoachesPage />);
    await screen.findByText("Not on payroll");
    expect(repo.loadCoachRates).toHaveBeenCalledOnce();
  });
});

describe("saving a rate", () => {
  it("sends a teaching rate and refreshes the row", async () => {
    await open("Ben", "Set a rate");
    expect(screen.getByRole("heading", { name: "Set a rate for Ben" })).toBeTruthy();
    expect(screen.getByLabelText("Per (minutes)")).toHaveProperty("value", "60");
    type("Amount (S$)", "33.5");
    type("Per (minutes)", "45");
    type("From", "2026-12-01");
    repo.loadCoachRates.mockResolvedValue(ok([...rates, { ...rate("b", 33.5, "main", "2026-12-01"), unit_minutes: 45 }]));
    click("Save");
    await screen.findByText("S$33.50 per 45 min");
    expect(repo.insertCoachRate.mock.calls).toEqual([[
      { coach_id: "b", amount: 33.5, unit_minutes: 45, effective_from: "2026-12-01", role: "main" }]]);
    expect(cells("Ben")[5]).toBe("1 Dec 2026");
    expect(screen.getByRole("status").textContent).toBe("Rate saved.");
    expect(button("Save")).toBeNull();
    expect(repo.fetchCoachPage).toHaveBeenCalledOnce();
  });

  it("refills the fields when switching between teaching and shadow, and sends the shadow role", async () => {
    await open("Ann", "Change rate");
    expect(screen.getByLabelText("Amount (S$)")).toHaveProperty("value", "40");
    type("Rate type", "shadow");
    expect(screen.getByLabelText("Amount (S$)")).toHaveProperty("value", "15");
    type("Rate type", "main");
    expect(screen.getByLabelText("Amount (S$)")).toHaveProperty("value", "40");
    type("Rate type", "shadow");
    type("From", "2026-12-01");
    click("Save");
    await screen.findByText("Rate saved.");
    expect(repo.insertCoachRate.mock.calls).toEqual([[
      { coach_id: "a", amount: 15, unit_minutes: 60, effective_from: "2026-12-01", role: "shadow" }]]);
  });

  it("a disabled coach can still have a rate set", async () => {
    await open("Cy", "Change rate");
    expect(button("Disable")).toBeNull();
    type("From", "2026-12-01");
    click("Save");
    await screen.findByText("Rate saved.");
    expect(repo.insertCoachRate.mock.calls[0][0]).toMatchObject({ coach_id: "c", amount: 20 });
  });

  it("prevents typing, closing or saving again over a pending save", async () => {
    await open("Ann", "Change rate");
    type("From", "2026-12-01");
    repo.insertCoachRate.mockReturnValue(new Promise(() => {}));
    click("Save");
    for (const label of ["Rate type", "Amount (S$)", "Per (minutes)", "From"])
      expect(screen.getByLabelText(label).matches(":disabled")).toBe(true);
    for (const name of ["Save", "Cancel", "Dismiss"]) expect(button(name)!.matches(":disabled")).toBe(true);
  });

  it("keeps the draft and shows a refusal in the box", async () => {
    await open("Ann", "Change rate");
    click("Save");
    expect(screen.getByRole("alert").textContent).toBe("Enter a rate amount and the date it takes effect.");
    type("From", "2026-12-01");
    repo.insertCoachRate.mockResolvedValue({ status: 409, error: { message: "Refused" } });
    click("Save");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Could not save rate: Refused"));
    expect(screen.getByLabelText("From")).toHaveProperty("value", "2026-12-01");
    expect(screen.queryByText("Rate saved.")).toBeNull();
  });

  it("after an unknown outcome, closing the box reads the rates again", async () => {
    await open("Ben", "Set a rate");
    type("Amount (S$)", "30");
    type("From", "2026-12-01");
    repo.insertCoachRate.mockRejectedValue(new Error("offline"));
    click("Save");
    await screen.findByText("Connection lost. Reload to check the rate before trying again.");
    repo.loadCoachRates.mockResolvedValue(ok([...rates, rate("b", 30, "main", "2026-12-01")]));
    click("Cancel");
    await screen.findByText("S$30.00 per 60 min");
    expect(screen.queryByText("Not on payroll")).toBeNull();
  });
});

describe("a rate that has not started", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-21T16:30:00Z"));
  });
  afterEach(() => { vi.useRealTimers(); });

  it("sits under today's rate with its date, and today is the Singapore day", async () => {
    repo.loadCoachRates.mockResolvedValue(ok([
      rate("a", 40, "main", "2026-12-22"), rate("a", 45, "main", "2027-01-01"),
      rate("a", 15, "shadow", "2026-01-01"), rate("a", 18, "shadow", "2027-02-01"),
    ]));
    render(<CoachesPage />);
    await screen.findByText("S$40.00 per 60 min");
    expect(cells("Ann").slice(4, 7)).toEqual([
      "S$40.00 per 60 minS$45.00 per 60 min from 1 Jan 2027",
      "22 Dec 2026",
      "S$15.00 per 60 minS$18.00 per 60 min from 1 Feb 2027",
    ]);
  });

  it("a second scheduled raise shows too, so a saved rate never vanishes", async () => {
    await open("Ann", "Change rate");
    type("Amount (S$)", "50");
    type("From", "2027-02-01");
    repo.loadCoachRates.mockResolvedValue(ok([
      rate("a", 50, "main", "2027-02-01"), rate("a", 40), rate("a", 45, "main", "2027-01-01"),
    ]));
    click("Save");
    await screen.findByText("S$50.00 per 60 min from 1 Feb 2027");
    expect(cells("Ann")[4]).toBe("S$40.00 per 60 minS$45.00 per 60 min from 1 Jan 2027S$50.00 per 60 min from 1 Feb 2027");
  });

  it("a tab left open past Singapore midnight fills the box with the new day's rate", async () => {
    repo.loadCoachRates.mockResolvedValue(ok([rate("a", 40), rate("a", 45, "main", "2026-12-23")]));
    render(<CoachesPage />);
    await screen.findByText("S$40.00 per 60 min");
    vi.setSystemTime(new Date("2026-12-22T16:30:00Z"));
    menu("Ann");
    click("Change rate");
    expect(screen.getByLabelText("Amount (S$)")).toHaveProperty("value", "45");
    expect(cells("Ann")[4]).toBe("S$45.00 per 60 min");
    expect(repo.loadCoachRates).toHaveBeenCalledOnce();
  });

  it("never says Not on payroll beside a rate the coach does have", async () => {
    repo.loadCoachRates.mockResolvedValue(ok([
      rate("a", 15, "shadow", "2026-01-01"), rate("b", 30, "main", "2027-01-01"),
    ]));
    render(<CoachesPage />);
    await screen.findByText("Not on payroll");
    expect(cells("Ann").slice(4, 7)).toEqual(["No teaching rate", "—", "S$15.00 per 60 min"]);
    expect(cells("Ben").slice(4, 7)).toEqual(["No teaching rate yetS$30.00 per 60 min from 1 Jan 2027", "—", "—"]);
    expect(cells("Cy")[4]).toBe("Not on payroll");
  });

  it("the rate box starts from today's rate, or the next one when none has started", async () => {
    repo.loadCoachRates.mockResolvedValue(ok([
      rate("a", 40), rate("a", 45, "main", "2027-01-01"), rate("b", 30, "main", "2027-01-01"),
    ]));
    await open("Ann", "Change rate");
    expect(screen.getByLabelText("Amount (S$)")).toHaveProperty("value", "40");
    click("Cancel");
    menu("Ben");
    click("Change rate");
    expect(screen.getByRole("heading", { name: "Change rate for Ben" })).toBeTruthy();
    expect(screen.getByLabelText("Amount (S$)")).toHaveProperty("value", "30");
  });
});

describe("rates that did not arrive", () => {
  it.each([
    ["refused", () => Promise.resolve({ data: null, error: new Error("denied") })],
    ["lost", () => Promise.reject(new Error("offline"))],
  ])("a %s read shows an error with Retry, never a pay fact", async (_name, answer) => {
    repo.loadCoachRates.mockImplementationOnce(answer);
    render(<CoachesPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Could not load pay rates.");
    expect(cells("Ben").slice(4, 7)).toEqual(["Unavailable", "Unavailable", "Unavailable"]);
    expect(screen.queryByText("Not on payroll")).toBeNull();
    menu("Ben");
    expect(button("Disable")).toBeTruthy();
    expect(button("Set a rate")).toBeNull();
    click("Retry");
    await screen.findByText("Not on payroll");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("no rates at all after Wages access was removed reads as unavailable, never Not on payroll", async () => {
    repo.loadCoachRates.mockResolvedValue(ok([]));
    repo.canStillViewPay.mockResolvedValue(false);
    render(<CoachesPage />);
    await screen.findByRole("alert");
    expect(repo.canStillViewPay.mock.calls).toEqual([["t1"]]);
    expect(cells("Ann").slice(4, 7)).toEqual(["Unavailable", "Unavailable", "Unavailable"]);
    expect(screen.queryByText("Not on payroll")).toBeNull();
  });

  it("a business with no rates yet still says Not on payroll", async () => {
    repo.loadCoachRates.mockResolvedValue(ok([]));
    render(<CoachesPage />);
    expect(await screen.findAllByText("Not on payroll")).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says the rate was saved even when the re-read fails, and shows no old rate", async () => {
    await open("Ann", "Change rate");
    type("From", "2026-12-01");
    repo.loadCoachRates.mockResolvedValue({ data: null, error: new Error("denied") });
    click("Save");
    await screen.findByRole("alert");
    expect(screen.getByText("Rate saved.")).toBeTruthy();
    expect(cells("Ann")[4]).toBe("Unavailable");
  });

  it("a late answer for the old page never lands on the new one", async () => {
    let late!: (value: unknown) => void;
    repo.fetchCoachPage.mockImplementation(async ({ search }) =>
      search ? { ...page, total: 1, rows: [coach("d", "Dee")] } : page);
    repo.loadCoachRates.mockImplementation((ids: string[]) =>
      ids[0] === "d" ? Promise.resolve(ok([rate("d", 55)])) : new Promise(resolve => { late = resolve; }));
    render(<CoachesPage />);
    await screen.findByText("Ben");
    expect(cells("Ben").slice(4, 7)).toEqual(["Loading…", "Loading…", "Loading…"]);
    expect(screen.queryByText("Not on payroll")).toBeNull();
    fireEvent.change(screen.getByLabelText("Search coaches"), { target: { value: "Dee" } });
    await screen.findByText("S$55.00 per 60 min");
    await act(async () => { late(ok([])); });
    expect(cells("Dee")[4]).toBe("S$55.00 per 60 min");
  });
});
