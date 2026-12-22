import { render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NO_ACCESS, type Grid } from "@/lib/permissions";

const h = vi.hoisted(() => ({ permissions: { current: {} as object }, repo: {} as Record<string, ReturnType<typeof vi.fn>> }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.permissions.current }));
vi.mock("./dao/setup.repo", () => Object.fromEntries(
  ["loadName", "loadPayNow", "countLocations", "countClassTypes", "countCoaches", "countClasses",
    "countPricedClassTypes", "countLevels", "countPackages", "countFamilies"]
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
const payNow = (over: object) =>
  h.repo.loadPayNow.mockResolvedValue({ data: { paynow_uen: null, paynow_mobile: null, paynow_qr_url: null, ...over }, error: null });
const step = (key: string) => within(screen.getByTestId(`setup-${key}`));

beforeEach(() => {
  signIn(FULL);
  for (const name of Object.keys(h.repo)) h.repo[name] = vi.fn().mockResolvedValue({ count: 2, error: null });
  h.repo.loadName.mockResolvedValue({ data: { display_name: "Bluefin" }, error: null });
  payNow({ paynow_uen: "2026A" });
});

it("lists the steps in order with what exists, and links each to its page", async () => {
  render(<SetupPage />);
  await screen.findByText("6 of 6 done");
  const rows = screen.getAllByRole("listitem");
  expect(rows.map((r) => [within(r).queryByRole("link")?.getAttribute("href"), r.textContent])).toEqual([
    ["/business", "Business nameBluefinOpen "],
    ["/locations", "Locations2 locationsOpen "],
    ["/settings/class-types", "Class types2 class typesOpen "],
    ["/coaches", "Coaches2 coachesOpen "],
    ["/classes", "Classes2 classesOpen "],
    ["/settings/invoices", "PayNowUEN addedOpen "],
    ["/settings/class-types", "Trial pricesOptional2 class types have a trial priceOpen "],
    ["/levels", "Levels and skillsOptional2 levelsOpen "],
    ["/settings/packages", "Packages for saleOptional2 packages for saleOpen "],
    ["/parents", "Share your join codeOptional2 familiesOpen "],
  ]);
});

it("counts only the required steps", async () => {
  h.repo.countLocations.mockResolvedValue({ count: 0, error: null });
  h.repo.loadName.mockResolvedValue({ data: { display_name: "  " }, error: null });
  h.repo.countLevels.mockResolvedValue({ count: 0, error: null });
  render(<SetupPage />);
  await screen.findByText("4 of 6 done");
  expect(step("name").getByText("No name yet")).toBeTruthy();
  expect(step("locations").getByRole("img", { name: "Not done" })).toBeTruthy();
  expect(step("levels").getByText("No levels yet")).toBeTruthy();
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

it("gives front desk plain text where it can't go, and never reads prices or packages for it", async () => {
  signIn({});
  render(<SetupPage />);
  await screen.findByText("6 of 6 done");
  for (const key of ["name", "paynow", "packages"]) expect(step(key).queryByRole("link")).toBeNull();
  expect(step("locations").getByRole("link")).toBeTruthy();
  for (const key of ["trialPrices", "packages"]) {
    expect(step(key).queryByRole("img")).toBeNull();
    expect(step(key).queryByText(/yet/)).toBeNull();
  }
  expect(h.repo.countPackages).not.toHaveBeenCalled();
  expect(h.repo.countPricedClassTypes).not.toHaveBeenCalled();
});

it("says which step it could not check, and never calls it not done", async () => {
  h.repo.countCoaches.mockResolvedValue({ count: null, error: { message: "x" } });
  h.repo.countClasses.mockRejectedValue(new Error("offline"));
  render(<SetupPage />);
  await screen.findByText("4 of 6 done");
  expect(screen.getByRole("alert").textContent).toContain("Could not check: Coaches, Classes.");
  expect(step("coaches").getByText("Could not check")).toBeTruthy();
  expect(step("coaches").queryByRole("img", { name: "Not done" })).toBeNull();
});
