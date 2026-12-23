import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import OverviewPage from "./page";
import type { OverviewChild, OverviewQuery, OverviewRow, OverviewSummary, Show } from "./types";

const h = vi.hoisted(() => ({ read: vi.fn(), choices: vi.fn(), save: vi.fn(), sizes: vi.fn(), billing: "edit" }));
vi.mock("./dao/overview.repo", () => ({
  fetchOverviewPage: (...args: unknown[]) => h.read(...args), fetchOverviewChoices: (...args: unknown[]) => h.choices(...args),
}));
vi.mock("@/lib/packageSizes.repo", () => ({ readPackageSizes: (...args: unknown[]) => h.sizes(...args) }));
vi.mock("@/lib/paymentTag.rpc", () => ({ savePaymentTag: (...args: unknown[]) => h.save(...args) }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ userId: "u1", tenantId: "t1", perms: { levels: { billing: h.billing, packages: "view" } } }),
}));

const mia: OverviewChild = { id: "mia", full_name: "Mia Tan", tag: "monthly", coverage: "package", lessons_left: 8,
  starts_on: null, mismatch: true };
const leo: OverviewChild = { id: "leo", full_name: "Leo Tan", tag: "package", coverage: "ad_hoc", lessons_left: null,
  starts_on: "2027-01-05", mismatch: false };
const family = (n: number, patch: Partial<OverviewRow> = {}): OverviewRow => ({ id: String(n), parent_name: `Family ${n}`,
  email: null, owed: 0, overdue: 0, invoices: 0, credit: 0, charge: 0, lessons_left: null, children: [], ...patch });
const tan = family(0, { parent_name: "Tan Wei Ling", owed: 1284.5, overdue: 100, invoices: 2, credit: 12.5, charge: 8,
  lessons_left: 8, children: [mia, leo] });
const all = [tan, ...Array.from({ length: 50 }, (_, i) => family(i + 1))];
const full: OverviewSummary = { canSeePackages: true, owed: 1317.8, overdue: 100, credit: 12.5, charge: 8, monthly: 4,
  package: 3, mismatch: 2, unlinked: 0 };
const noPackages: OverviewSummary = { ...full, canSeePackages: false, mismatch: null };
const answer = (summary: OverviewSummary, rows = all) => async ({ offset }: OverviewQuery) => ({
  rows: rows.slice(offset, offset + 50), total: rows.length, scopeTotal: rows.length, offset, revision: "a".repeat(64), summary,
});
const denied = () => Object.assign(new Error("insufficient_privilege"), { code: "42501" });

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const headers = () => screen.getAllByRole("columnheader").map(th => th.textContent);
const rowOf = (name: string) => within(screen.getByText(name).closest("tr") as HTMLElement);
const cards = () => within(screen.getByTestId("overview-cards"));

beforeEach(() => {
  h.billing = "edit";
  h.read = vi.fn().mockImplementation(answer(full));
  h.choices = vi.fn().mockImplementation(async () => ({ ...(await answer(full, [])({ offset: 0 } as OverviewQuery)) }));
  h.save = vi.fn().mockResolvedValue(null);
  h.sizes = vi.fn().mockResolvedValue([{ id: "k", parentId: "0", tenantId: "t1", studentId: null, categoryId: null,
    startsOn: "2026-01-01", expiresOn: null, bought: 10, left: 8 }]);
});

it("shows the school's totals, the five columns, and what one family owes", async () => {
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Overview");
  expect(headers()).toEqual(["Family", "Owes", "Package lessons left", "Credit waiting", "Children"]);
  expect(cards().getByText("S$1,317.80")).toBeTruthy();
  expect(cards().getByText("S$100.00").className).toContain("text-status-danger-text");
  expect(cards().getByText("1 family")).toBeTruthy();
  expect(cards().getByText("S$12.50")).toBeTruthy();
  const row = rowOf("Tan Wei Ling");
  expect(row.getByRole("link", { name: "S$1,284.50" }).getAttribute("href")).toBe("/invoices?status=outstanding");
  expect(row.getByText("S$100.00 overdue").className).toContain("text-status-danger-text");
  expect(row.getByText("S$8.00 goes on the next invoice")).toBeTruthy();
  await waitFor(() => expect(row.getByText("8 left").querySelector<HTMLElement>("[style]")?.style.width).toBe("80%"));
  const quiet = rowOf("Family 1");
  expect(quiet.getByText("Nothing owed")).toBeTruthy();
  expect(quiet.getByText("No active children")).toBeTruthy();
  expect(quiet.queryByRole("link")).toBeNull();
});

it("gives each child a line with the tag, and the automatic label with a warning only when they disagree", async () => {
  render(<OverviewPage />);
  const [first, second] = (await screen.findAllByRole("listitem")).map(line => within(line));
  expect(first.getByText("Mia Tan")).toBeTruthy();
  expect(first.getByLabelText<HTMLSelectElement>("Payment tag for Mia Tan").value).toBe("monthly");
  expect(first.getByText("Package · 8 left")).toBeTruthy();
  expect(first.getByText("Doesn't match")).toBeTruthy();
  expect(second.queryByText("Ad-hoc")).toBeNull();
  expect(second.getByText("Leo Tan").title).toBe("No package covers this child");
  expect(second.getByText("Package starts 5 Jan 2027")).toBeTruthy();
  expect(second.queryByText("Doesn't match")).toBeNull();
});

it("shows each sibling's own package lessons, since the family's bar adds them up", async () => {
  const matched = (kid: OverviewChild, lessons_left: number) => ({ ...kid, coverage: "package", lessons_left, starts_on: null, mismatch: false }) as OverviewChild;
  h.read.mockImplementation(answer(full, [{ ...tan, lessons_left: 10, children: [matched(mia, 1), matched(leo, 9)] }]));
  const { unmount } = render(<OverviewPage />);
  expect(await screen.findByText("Package · 1 left")).toBeTruthy();
  expect(screen.getByText("Package · 9 left")).toBeTruthy();
  unmount();
  h.read.mockImplementation(answer(full, [{ ...tan, lessons_left: 9, children: [matched(leo, 9)] }]));
  render(<OverviewPage />);
  await screen.findByText("Leo Tan");
  expect(screen.queryByText("Package · 9 left")).toBeNull();
});

it("shows nothing about packages to a role without Packages", async () => {
  const strip = (kid: OverviewChild) => ({ ...kid, coverage: null, lessons_left: null, starts_on: null, mismatch: null });
  h.read.mockImplementation(answer(noPackages, [{ ...tan, lessons_left: null, children: [mia, leo].map(strip) }]));
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  expect(headers()).toEqual(["Family", "Owes", "Credit waiting", "Children"]);
  expect(screen.getByRole("button", { name: "Package students (3)" })).toBeTruthy();
  expect(screen.queryByText(/Doesn't match|left$|Ad-hoc|Package starts/)).toBeNull();
  expect(screen.queryByRole("button", { name: /Doesn't match/ })).toBeNull();
  click("Filters");
  expect(screen.getAllByRole("option", { name: /Family|Owes|lessons left|Credit waiting|Children/ }).map(o => o.textContent))
    .toEqual(["Family", "Owes", "Credit waiting", "Children"]);
});

it("says a read failed, shows no amount or count, and loads again on Retry", async () => {
  h.read.mockRejectedValueOnce(new Error("offline"));
  render(<OverviewPage />);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load what families owe.");
  expect(document.body.textContent).not.toMatch(/S\$|\(\d|Total owed|No families/);
  click("Retry");
  await screen.findByText("Tan Wei Ling");
  expect(cards().getByText("S$1,317.80")).toBeTruthy();
});

it("shows no amount before the first answer", async () => {
  h.read.mockReturnValue(new Promise(() => {}));
  render(<OverviewPage />);
  expect(screen.getByText("Loading…")).toBeTruthy();
  expect(cards().getAllByText("—")).toHaveLength(3);
  expect(document.body.textContent).not.toMatch(/S\$|\(\d|Nothing overdue|No families/);
});

it("drops the totals when a later read fails", async () => {
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  h.read.mockRejectedValueOnce(new Error("offline"));
  click("Next");
  await screen.findByRole("alert");
  expect(document.body.textContent).not.toMatch(/S\$|\(\d/);
});

it("goes back to the first page and asks for the chosen students", async () => {
  render(<OverviewPage />);
  await screen.findByText("1–50 of 51");
  click("Next");
  await screen.findByText("51–51 of 51");
  click("Monthly students (4)");
  await waitFor(() => expect(h.read.mock.lastCall).toEqual([expect.objectContaining({ offset: 0 }), "monthly"]));
  await screen.findByText("1–50 of 51");
  click("Doesn't match (2)");
  await waitFor(() => expect(h.read.mock.lastCall?.[1]).toBe("mismatch"));
  click("Clear all");
  await waitFor(() => expect(h.read.mock.lastCall?.[1]).toBe("all"));
});

it("reads the list again after a tag is saved, and not when the save is refused", async () => {
  render(<OverviewPage />);
  const select = await screen.findByLabelText("Payment tag for Mia Tan");
  h.save.mockResolvedValueOnce("Only an admin who can change Billing can.");
  fireEvent.change(select, { target: { value: "package" } });
  await screen.findByRole("alert");
  expect(h.read).toHaveBeenCalledTimes(1);
  h.read.mockImplementation(answer({ ...full, monthly: 3, package: 4, mismatch: 1 },
    [{ ...tan, children: [{ ...mia, tag: "package", mismatch: false }, leo] }]));
  fireEvent.change(select, { target: { value: "package" } });
  await screen.findByRole("button", { name: "Doesn't match (1)" });
  expect(h.save).toHaveBeenLastCalledWith("mia", "package");
  expect(h.read).toHaveBeenCalledTimes(2);
  expect(screen.queryByText("Doesn't match")).toBeNull();
});

it("shows tags as plain words to a role that can only view Billing", async () => {
  h.billing = "view";
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  expect(screen.queryByRole("combobox")).toBeNull();
  expect(within(screen.getAllByRole("listitem")[0]).getByText("Monthly")).toBeTruthy();
});

it("falls back to All families when Packages is taken away", async () => {
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  h.read.mockImplementation(async (query: OverviewQuery, show: Show) => {
    if (show === "mismatch") throw denied();
    return answer(noPackages, [family(1)])(query);
  });
  click("Doesn't match (2)");
  await screen.findByText("Family 1");
  expect(h.read.mock.calls.map(([, show]) => show)).toEqual(["all", "mismatch", "all"]);
  expect(screen.getByRole("button", { name: "All families" }).getAttribute("aria-pressed")).toBe("true");
  expect(screen.queryByRole("button", { name: /Doesn't match/ })).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("drops the lessons-left sort when Packages is taken away", async () => {
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  h.read.mockImplementation(async (query: OverviewQuery) => {
    if (query.sort.key === "lessons_left") throw denied();
    return answer(noPackages, [family(1)])(query);
  });
  click("Package lessons left");
  await screen.findByText("Family 1");
  expect(h.read.mock.calls.map(([query]) => query.sort.key)).toEqual(["parent_name", "lessons_left", "parent_name"]);
});

it("removes package details when the lessons-left choices are refused", async () => {
  render(<OverviewPage />);
  await screen.findByText("Package · 8 left");
  h.choices.mockRejectedValue(denied());
  h.read.mockReturnValue(new Promise(() => {}));
  click("Filters");
  await waitFor(() => expect(h.read).toHaveBeenCalledTimes(2));
  expect(screen.queryByText(/8 left|Doesn't match/)).toBeNull();
  expect(headers()).toEqual(["Family", "Owes", "Credit waiting", "Children"]);
});

it("shows the error, once, when Billing itself is taken away", async () => {
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  h.read.mockImplementation(async () => { throw denied(); });
  click("Doesn't match (2)");
  await screen.findByRole("alert");
  expect(h.read.mock.calls.map(([, show]) => show)).toEqual(["all", "mismatch", "all"]);
});

it.each([[1, "1 child has no parent account, so they are not listed here."],
  [2, "2 children have no parent account, so they are not listed here."]])(
  "says when %i children are missing from the list", async (unlinked, words) => {
    h.read.mockImplementation(answer({ ...full, unlinked }));
    render(<OverviewPage />);
    expect((await screen.findByRole("link", { name: words })).getAttribute("href")).toBe("/students");
  });

it("says nothing about unlisted children when there are none", async () => {
  render(<OverviewPage />);
  await screen.findByText("Tan Wei Ling");
  expect(screen.queryByText(/no parent account/)).toBeNull();
});
