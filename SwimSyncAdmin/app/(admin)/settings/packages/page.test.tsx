import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { access, repo, settings, products, terms } = vi.hoisted(() => ({
  access: { status: "ready", userId: "u1", tenantId: "t1", perms: { levels: { packages: "edit" } } },
  repo: {
    loadCategories: vi.fn(), loadTenantSettings: vi.fn(), insertProduct: vi.fn(),
    updateProductActive: vi.fn(), updateProductSingleChild: vi.fn(),
  },
  settings: { loadPackageSettings: vi.fn(), savePackageSettings: vi.fn() },
  terms: vi.fn(),
  products: { loadAllProducts: vi.fn(), fetchProductPage: vi.fn(), fetchProductChoices: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => access }));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});
vi.mock("@/app/(admin)/packages/dao/packages.repo", () => repo);
vi.mock("@/app/(admin)/packages/dao/packages.rpc", () => ({ myTenantId: async () => "t1" }));
vi.mock("@/app/(admin)/packages/dao/productPage.rpc", () => products);
vi.mock("./dao/packageSettings.repo", () => settings);
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: terms }));

import PackagesForSalePage from "./page";

const product = (id: string, over = {}) => ({
  id, name: `Pack ${id}`, category_id: null, category_name: null, lesson_count: 10, rate_per_lesson: 30,
  validity_weeks: 12, no_expiry: false, is_active: true, holder_count: 0, single_child: false, ...over,
});
let db: Record<string, unknown>;

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = async () => {
  const view = render(<PackagesForSalePage />);
  await flush();
  return view;
};
const press = async (name: string) => {
  fireEvent.click(screen.getByRole("button", { name }));
  await flush();
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const DEFAULT = "Default package for all classes";
const HOLIDAY = "A cancelled holiday adds";

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  access.perms.levels.packages = "edit";
  db = { default_package_product_id: "any", low_package_lessons: 2, package_expiry_warning_days: 14, holiday_extension_days: 7 };
  settings.loadPackageSettings.mockImplementation(async () => ({ data: { ...db }, error: null }));
  settings.savePackageSettings.mockImplementation(async (_tenant: string, patch: object) => {
    Object.assign(db, patch);
    return { data: { ...db }, error: null, status: 200 };
  });
  const rows = [product("any"), product("other")];
  products.loadAllProducts.mockResolvedValue(rows);
  products.fetchProductPage.mockResolvedValue({ rows, offset: 0, total: 2, scopeTotal: 2, revision: "a".repeat(64) });
  repo.loadCategories.mockResolvedValue({ data: [{ id: "c1", name: "Squad", classes: [] }], error: null });
  repo.loadTenantSettings.mockResolvedValue({ data: { referral_enabled: true, referral_discount_type: "percent", referral_discount_value: 10 }, error: null });
  repo.updateProductActive.mockResolvedValue({ error: null });
  terms.mockResolvedValue({ data: null, error: null });
});

it("holds the packages, then the settings, with a link to Packages", async () => {
  await open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Packages for sale");
  expect(screen.getByRole("link", { name: "Packages" }).getAttribute("href")).toBe("/packages");
  const table = screen.getByRole("table");
  expect(table.compareDocumentPosition(screen.getByLabelText(DEFAULT)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByTestId("settings-example").textContent).toMatch(/2 lessons or fewer left/);
});

it("writes nothing when nothing changed", async () => {
  await open();
  type("Running low at", "5");
  type("Running low at", "2");
  expect(screen.queryByTestId("save-bar")).toBeNull();
  expect(settings.savePackageSettings).not.toHaveBeenCalled();
});

it.each([
  [DEFAULT, "other", { default_package_product_id: "other" }, { default_package_product_id: "any" }],
  [DEFAULT, "", { default_package_product_id: null }, { default_package_product_id: "any" }],
  ["Running low at", "0", { low_package_lessons: 0 }, { low_package_lessons: 2 }],
  ["Or this close to the end date", "21", { package_expiry_warning_days: 21 }, { package_expiry_warning_days: 14 }],
  [HOLIDAY, "90", { holiday_extension_days: 90 }, { holiday_extension_days: 7 }],
])("changing %s to '%s' writes only its column", async (label, value, patch, seen) => {
  await open();
  type(label, value);
  await press("Save changes");
  expect(settings.savePackageSettings.mock.calls).toEqual([["t1", patch, seen]]);
});

it.each(["91", "-1", ""])("refuses '%s' holiday days", async (days) => {
  await open();
  type(HOLIDAY, days);
  await press("Save changes");
  expect(screen.getByRole("alert").textContent).toBe("Enter the days a cancelled holiday adds as a whole number from 0 to 90.");
  expect(settings.savePackageSettings).not.toHaveBeenCalled();
});

it("shows a view-only role every value, disabled, and no way to add or retire", async () => {
  access.perms.levels.packages = "view";
  await open();
  const values = [DEFAULT, "Running low at", "Or this close to the end date", HOLIDAY]
    .map((label) => screen.getByLabelText(label) as HTMLInputElement);
  expect(values.map((field) => field.value)).toEqual(["any", "2", "14", "7"]);
  for (const field of values) expect(field.matches(":disabled")).toBe(true);
  expect(screen.queryByRole("button", { name: /^(Add package|Retire|Change)$/ })).toBeNull();
  expect(within(screen.getByRole("table")).getByText("Pack any")).toBeTruthy();
});

it.each(["none", "view"])("opens nothing extra for Packages %s", async (level) => {
  access.perms.levels.packages = level;
  await open();
  expect(products.loadAllProducts).toHaveBeenCalledTimes(level === "none" ? 0 : 1);
  expect(settings.loadPackageSettings).toHaveBeenCalledTimes(level === "none" ? 0 : 1);
});

it("reads the default again after retiring it, and keeps other unsaved changes", async () => {
  repo.updateProductActive.mockImplementation(async () => {
    db.default_package_product_id = null;
    return { error: null };
  });
  await open();
  type(HOLIDAY, "9");
  fireEvent.click(screen.getAllByRole("button", { name: "Retire" })[0]);
  await press("Retire package");
  expect(repo.updateProductActive).toHaveBeenCalledWith("any", false);
  expect((screen.getByLabelText(DEFAULT) as HTMLSelectElement).value).toBe("");
  expect((screen.getByLabelText(HOLIDAY) as HTMLInputElement).value).toBe("9");
});

it("lets a save finish and report before reading the settings again", async () => {
  let answer = (_reply: unknown) => {};
  await open();
  type(HOLIDAY, "9");
  settings.savePackageSettings.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  await press("Save changes");
  fireEvent.click(screen.getAllByRole("button", { name: "Retire" })[0]);
  await press("Retire package");
  answer({ data: null, error: { message: "refused by the test" }, status: 400 });
  await flush();
  expect((screen.getByLabelText(HOLIDAY) as HTMLInputElement).value).toBe("9");
  expect(screen.getByTestId("save-bar").textContent).toContain("refused by the test");
});

it("reads the settings again after a save that a retired package overlapped", async () => {
  let answer = (_reply: unknown) => {};
  await open();
  type(HOLIDAY, "9");
  settings.savePackageSettings.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  await press("Save changes");
  const before = { ...db, holiday_extension_days: 9 };
  repo.updateProductActive.mockImplementation(async () => {
    db = { ...before, default_package_product_id: null };
    return { error: null };
  });
  fireEvent.click(screen.getAllByRole("button", { name: "Retire" })[0]);
  await press("Retire package");
  answer({ data: before, error: null, status: 200 });
  await flush();
  expect((screen.getByLabelText(DEFAULT) as HTMLSelectElement).value).toBe("");
  expect((screen.getByLabelText(HOLIDAY) as HTMLInputElement).value).toBe("9");
});

it("offers no new package until class types and the referral discount are known", async () => {
  repo.loadCategories.mockResolvedValue({ data: null, error: { message: "offline" } });
  await open();
  expect((screen.getByRole("button", { name: "Add package" }) as HTMLButtonElement).disabled).toBe(true);
});

it("closes the new package dialog when the role drops to view", async () => {
  const { rerender } = await open();
  await press("Add package");
  expect(screen.getByRole("option", { name: "Squad classes only" })).toBeTruthy();
  expect(screen.getByText(/Uses your usual referral discount \(10%/)).toBeTruthy();
  for (const level of ["view", "edit"]) {
    access.perms.levels.packages = level;
    rerender(<PackagesForSalePage />);
    await flush();
    expect(screen.queryByRole("button", { name: "Create package" })).toBeNull();
  }
});

it.each([[true, 1], [false, 0]])("offers a package with no end date only while missed lessons are charged (%s)", async (enabled, shown) => {
  terms.mockResolvedValue({ data: { id: 1, enabled, notice_hours: 4 }, error: null });
  await open();
  await press("Add package");
  expect(screen.queryAllByRole("radio", { name: "No end date" })).toHaveLength(shown);
  expect(screen.queryAllByText(/missed lesson/)).toHaveLength(shown);
  expect((screen.getByLabelText("Weeks valid") as HTMLInputElement).value).toBe("12");
});

it.each([
  [{ code: "23514", message: "Packages with no end date can only be sold while missed lessons are charged." }, "Packages with no end date can only be sold while missed lessons are charged."],
  [{ code: "57014", message: "canceling statement" }, "Could not update that package."],
])("a refused change says why when the reason is written for people (%#)", async (error, text) => {
  repo.updateProductActive.mockResolvedValue({ error });
  await open();
  fireEvent.click(screen.getAllByRole("button", { name: "Retire" })[0]);
  await press("Retire package");
  expect(screen.getAllByRole("alert").map((a) => a.textContent).join()).toContain(text);
});

it.each([
  ["on", { data: { id: 1, enabled: true, notice_hours: 4 }, error: null }, 0],
  ["off", { data: { id: 1, enabled: false, notice_hours: 4 }, error: null }, 1],
  ["never set", { data: null, error: null }, 1],
  ["unreadable", { data: null, error: { message: "offline" } }, 0],
])("says when packages with no end date are not on sale (charging %s)", async (_state, reply, notes) => {
  terms.mockResolvedValue(reply);
  products.loadAllProducts.mockResolvedValue([product("any", { no_expiry: true })]);
  await open();
  expect(screen.queryAllByText(/aren.t on sale, because/)).toHaveLength(notes);
});

it.each([
  ["and a package has no end date", { no_expiry: true }, 1],
  ["and every package has one", {}, 0],
])("says when the charging setting can't be read %s", async (_name, over, notes) => {
  terms.mockResolvedValue({ data: null, error: { message: "offline" } });
  products.loadAllProducts.mockResolvedValue([product("open", over)]);
  await open();
  expect(screen.queryAllByText(/Couldn.t check whether you charge for missed lessons/)).toHaveLength(notes);
});

it.each([[false, "any"], [null, "open"], [true, "open"]])("a default chosen earlier can't be saved once it is off sale (charging %s)", async (charging, kept) => {
  terms.mockResolvedValue(charging === null ? { data: null, error: { message: "offline" } } : { data: { enabled: charging }, error: null });
  products.loadAllProducts.mockResolvedValue([product("any"), product("open", { no_expiry: true })]);
  sessionStorage.setItem("swimsync-settings:u1:t1:packages", JSON.stringify({
    default_package_product_id: { base: { default_package_product_id: "any" }, mine: { default_package_product_id: "open" } },
  }));
  await open();
  await press("Save changes");
  expect(db.default_package_product_id).toBe(kept);
  expect(screen.queryAllByText(/Pack open isn.t on sale, because/)).toHaveLength(kept === "any" ? 1 : 0);
});

it("a saved default that is off sale doesn't stop the other settings from saving", async () => {
  terms.mockResolvedValue({ data: { enabled: false }, error: null });
  products.loadAllProducts.mockResolvedValue([product("any", { no_expiry: true })]);
  await open();
  type(HOLIDAY, "9");
  await press("Save changes");
  expect(db.holiday_extension_days).toBe(9);
});
