import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NO_ACCESS, type Grid } from "@/lib/permissions";

const h = vi.hoisted(() => ({ permissions: { current: {} as object }, repo: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.permissions.current }));
vi.mock("./dao/setup.repo", () => Object.fromEntries(
  ["loadName", "loadPayNow", "countPayNowWaiting", "countLocations", "countClassTypes", "countCoaches", "countClasses",
    "loadClassTypeNames", "loadPricedClassTypes", "loadLevelSkills", "countPackages", "countFamilies", "loadNotUsed", "saveNotUsed"]
    .map((name) => {
      h.repo[name] = vi.fn();
      return [name, async (...args: unknown[]) => (h.repo[name] as (...a: unknown[]) => unknown)(...args)];
    })
));

import SetupPage from "./page";

const FULL: Partial<Grid> = { profile: "edit", pricing: "edit", billing: "edit", packages: "edit" };
const signIn = (levels: Partial<Grid>) => {
  h.permissions.current = { status: "ready", tenantId: "t1", perms: { levels: { ...NO_ACCESS, operations: "edit", ...levels } } };
};
const waiting = (count: number) => h.repo.countPayNowWaiting.mockResolvedValue({ count, error: null });
const payNow = (over: object) =>
  h.repo.loadPayNow.mockResolvedValue({ data: { paynow_uen: null, paynow_mobile: null, paynow_qr_url: null, ...over }, error: null });
const classTypes = (all: string[], priced: string[]) => {
  const rows = (names: string[]) => ({ data: names.map((name) => ({ id: name, name })), error: null });
  h.repo.loadClassTypeNames.mockResolvedValue(rows(all));
  h.repo.loadPricedClassTypes.mockResolvedValue(rows(priced));
};
const levels = (skills: Record<string, number>) =>
  h.repo.loadLevelSkills.mockResolvedValue({
    data: Object.entries(skills).map(([label, n]) => ({ label, tenant_level_skills: Array(n).fill({ id: "x" }) })), error: null,
  });
const step = (key: string) => within(screen.getByTestId(`setup-${key}`));

beforeEach(() => {
  signIn(FULL);
  for (const name of Object.keys(h.repo)) h.repo[name] = vi.fn().mockResolvedValue({ count: 2, error: null });
  h.repo.loadName.mockResolvedValue({ data: { display_name: "Bluefin" }, error: null });
  payNow({ paynow_uen: "2026A" });
  waiting(0);
  classTypes(["Group", "Private"], ["Group", "Private"]);
  levels({ Starfish: 6, Marlin: 3 });
  let saved: string[] = [];
  h.repo.loadNotUsed = vi.fn(async () => ({ data: { setup_not_used: saved }, error: null }));
  h.repo.saveNotUsed = vi.fn(async (_tenant: string, _read: string[], keys: string[]) => ({ data: { setup_not_used: (saved = keys) }, error: null }));
});

it("lists the steps in order with what exists, and links each to its page", async () => {
  render(<SetupPage />);
  await screen.findByText("10 of 10 done");
  const rows = screen.getAllByRole("listitem");
  expect(rows.map((r) => [within(r).queryByRole("link")?.getAttribute("href"), r.textContent])).toEqual([
    ["/business", "Business nameBluefinView"],
    ["/locations", "Locations2 locationsView"],
    ["/settings/class-types", "Class types2 class typesView"],
    ["/coaches", "Coaches2 coachesView"],
    ["/classes", "Classes2 classesView"],
    ["/settings/invoices", "PayNowUEN addedView"],
    ["/settings/class-types", "Trial pricesOptionalEvery class type has oneView"],
    ["/levels", "Levels and skillsOptional2 levels, all with skillsView"],
    ["/settings/packages", "Packages for saleOptional2 packages for saleView"],
    ["/parents", "Share your join codeOptional2 familiesView"],
  ]);
  expect(screen.queryByRole("button")).toBeNull();
});

it("counts required and optional steps alike", async () => {
  h.repo.countLocations.mockResolvedValue({ count: 0, error: null });
  h.repo.loadName.mockResolvedValue({ data: { display_name: "  " }, error: null });
  levels({});
  render(<SetupPage />);
  await screen.findByText("7 of 10 done");
  expect(step("name").getByText("No name yet")).toBeTruthy();
  expect(step("locations").getByRole("img", { name: "Not done" })).toBeTruthy();
  expect(step("levels").getByText("No levels yet")).toBeTruthy();
});

it.each([
  [[], [], "Not done", "No class types yet"],
  [["Group", "Squad"], ["Group"], "Not done", "Squad has no trial price"],
  [["Group", "Squad"], [], "Not done", "2 class types have no trial price"],
  [["Group", "Squad"], ["Group", "Squad"], "Done", "Every class type has one"],
])("trial prices are done only when every class type has one: %j priced %j", async (all, priced, icon, text) => {
  classTypes(all, priced);
  render(<SetupPage />);
  await screen.findByText(text);
  expect(step("trialPrices").getByRole("img", { name: icon })).toBeTruthy();
});

it.each([
  [{}, "Not done", "No levels yet"],
  [{ Starfish: 6, Marlin: 0 }, "Not done", "Marlin has no skills yet"],
  [{ Starfish: 0, Marlin: 0 }, "Not done", "2 levels have no skills yet"],
  [{ Starfish: 6 }, "Done", "1 level, all with skills"],
])("levels are done only when every level has skills: %j", async (skills, icon, text) => {
  levels(skills);
  render(<SetupPage />);
  await screen.findByText(text);
  expect(step("levels").getByRole("img", { name: icon })).toBeTruthy();
});

const none = { count: 0, error: null };

it("marks an optional step not used, out of the count, and brings it back", async () => {
  h.repo.countPackages.mockResolvedValue(none);
  render(<SetupPage />);
  await screen.findByText("9 of 10 done");
  expect(screen.getAllByRole("button")).toHaveLength(1);
  fireEvent.click(screen.getByRole("button", { name: "We don't use this: Packages for sale" }));
  await screen.findByText("9 of 9 done");
  expect(h.repo.saveNotUsed).toHaveBeenLastCalledWith("t1", [], ["packages"]);
  expect(step("packages").getByText("Not used")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Undo: Packages for sale" }));
  await screen.findByText("9 of 10 done");
  expect(h.repo.saveNotUsed).toHaveBeenLastCalledWith("t1", ["packages"], []);
});

it("never offers the button on a required step, and keeps other choices when saving", async () => {
  h.repo.countCoaches.mockResolvedValue(none);
  h.repo.countFamilies.mockResolvedValue(none);
  h.repo.loadNotUsed.mockResolvedValue({ data: { setup_not_used: ["levels"] }, error: null });
  render(<SetupPage />);
  await screen.findByText("8 of 10 done");
  expect(step("coaches").queryByRole("button")).toBeNull();
  fireEvent.click(step("joinCode").getByRole("button"));
  await waitFor(() => expect(h.repo.saveNotUsed).toHaveBeenCalledWith("t1", ["levels"], ["levels", "joinCode"]));
});

it("counts a step as done by itself once it is set up, even if marked not used", async () => {
  h.repo.loadNotUsed.mockResolvedValue({ data: { setup_not_used: ["packages"] }, error: null });
  render(<SetupPage />);
  await screen.findByText("10 of 10 done");
  expect(step("packages").getByRole("img", { name: "Done" })).toBeTruthy();
});

it("says when the choice was not saved, and changes nothing", async () => {
  h.repo.countPackages.mockResolvedValue(none);
  h.repo.saveNotUsed.mockResolvedValue({ data: null, error: { message: "x" } });
  render(<SetupPage />);
  await screen.findByText("9 of 10 done");
  fireEvent.click(step("packages").getByRole("button"));
  expect((await step("packages").findByRole("alert")).textContent).toBe("Not saved. Try again.");
  expect(screen.getByText("9 of 10 done")).toBeTruthy();
});

it("does not call an optional step not done when the choice could not be read", async () => {
  h.repo.countPackages.mockResolvedValue(none);
  h.repo.loadNotUsed.mockRejectedValue(new Error("offline"));
  render(<SetupPage />);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not check: Packages for sale.");
  expect(step("packages").queryByRole("img", { name: "Not done" })).toBeNull();
});

it.each([
  [{ paynow_mobile: "81234567" }, "Mobile number added"],
  [{ paynow_qr_url: "https://x/qr" }, "QR image added"],
  [{ paynow_uen: " " }, "No PayNow details yet"],
])("reads PayNow as the payment page does: %j", async (over, text) => {
  payNow(over);
  render(<SetupPage />);
  expect(await screen.findByText(text)).toBeTruthy();
});

it("PayNow isn't done while its only number is waiting to be checked", async () => {
  payNow({ paynow_qr_url: "https://x/qr" });
  waiting(1);
  render(<SetupPage />);
  expect(await screen.findByText("Number not checked yet")).toBeTruthy();
});

it.each([
  ["owner", FULL, "10 of 10 done", []],
  ["front desk", {}, "8 of 8 done", ["trialPrices", "packages"]],
  ["billing only", { operations: "view", billing: "edit" } as const, "8 of 8 done", ["trialPrices", "packages"]],
  ["packages only", { operations: "view", packages: "edit" } as const, "9 of 9 done", ["trialPrices"]],
])("a step %s can't see counts in neither number", async (_role, grid, text, hidden) => {
  signIn(grid);
  render(<SetupPage />);
  await screen.findByText(text);
  for (const key of hidden) {
    expect(step(key).queryByRole("img")).toBeNull();
    expect(step(key).queryByText(/yet/)).toBeNull();
  }
});

it("gives front desk plain text and no button where it can't go, and never reads prices or packages for it", async () => {
  signIn({});
  levels({});
  render(<SetupPage />);
  await screen.findByText("7 of 8 done");
  for (const key of ["name", "paynow", "packages"]) expect(step(key).queryByRole("link")).toBeNull();
  expect(step("locations").getByRole("link")).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(h.repo.countPackages).not.toHaveBeenCalled();
  expect(h.repo.loadPricedClassTypes).not.toHaveBeenCalled();
});

it("says which step it could not check, and never calls it not done", async () => {
  h.repo.countCoaches.mockResolvedValue({ count: null, error: { message: "x" } });
  h.repo.countClasses.mockRejectedValue(new Error("offline"));
  render(<SetupPage />);
  await screen.findByText("8 of 10 done");
  expect(screen.getByRole("alert").textContent).toContain("Could not check: Coaches, Classes.");
  expect(step("coaches").getByText("Could not check")).toBeTruthy();
  expect(step("coaches").queryByRole("img", { name: "Not done" })).toBeNull();
});
