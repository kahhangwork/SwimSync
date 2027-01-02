import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { access, repo, rpc, loadAllProducts, held } = vi.hoisted(() => ({
  held: { count: 0, rows: [] as object[], enabled: false },
  access: { status: "ready", tenantId: "tenant", perms: { levels: { packages: "edit", operations: "edit" } } },
  repo: {
    loadTenantSettings: vi.fn(), loadParentOptions: vi.fn(), loadChildren: vi.fn(),
    loadCategories: vi.fn(), loadLowSettings: vi.fn(),
  },
  rpc: { myTenantId: vi.fn(), renewalCandidates: vi.fn(), fetchSuggestedStart: vi.fn(), fetchPreviewPrice: vi.fn() },
  loadAllProducts: vi.fn(),
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => access }));
vi.mock("@/components/LessonReview", () => ({ useLessonReview: () => ({ enabled: held.enabled, review: vi.fn() }) }));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});
vi.mock("./dao/packages.repo", () => repo);
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: async () => ({ data: { id: 1, enabled: true, notice_hours: 4 }, error: null }) }));
vi.mock("./dao/packages.rpc", () => rpc);
vi.mock("./dao/backlogPage.rpc", () => ({ fetchBacklogPage: vi.fn(), fetchBacklogChoices: vi.fn() }));
vi.mock("./dao/lowPackages.rpc", () => ({ loadLowCoverage: vi.fn() }));
vi.mock("./dao/productPage.rpc", () => ({ loadAllProducts }));
vi.mock("./dao/purchasePage.rpc", () => ({
  loadAllPending: async () => [],
  fetchPurchaseChoices: vi.fn(),
  fetchPurchasePage: async (_query: unknown, panel: string) => ({
    rows: panel === "held" ? held.rows : [], offset: 0, total: panel === "held" ? held.rows.length : 0,
    scopeTotal: held.count, revision: "a".repeat(64), summary: { pending: 0, superseded: 0 },
  }),
}));

import PackagesPage from "./page";

const product = (id: string, over = {}) => ({
  id, name: id, category_id: null, category_name: null, lesson_count: 10, rate_per_lesson: 30, validity_weeks: 12,
  no_expiry: false, is_active: true, holder_count: 0, single_child: false, ...over,
});
const squad = { category_id: "squad", category_name: "Squad" };
const FAMILY = ["Any class", "Squad only", "No end date"];
const ONE_CHILD = ["One child", "One child squad"];
const CATALOGUE = [
  product("Any class"),
  product("Squad only", squad),
  product("No end date", { no_expiry: true }),
  product("One child", { single_child: true }),
  product("One child squad", { ...squad, single_child: true }),
  product("Retired", { is_active: false }),
];
const offered = (select: HTMLElement) =>
  within(select).getAllByRole("option").slice(1).map((o) => (o as HTMLOptionElement).value);

async function open() {
  const view = render(<PackagesPage />);
  await act(async () => {});
  return view;
}

beforeEach(() => {
  held.count = 0;
  held.rows = [];
  held.enabled = false;
  vi.clearAllMocks();
  access.perms.levels = { packages: "edit", operations: "edit" };
  repo.loadTenantSettings.mockResolvedValue({ data: { display_name: "Bluefin" }, error: null });
  repo.loadParentOptions.mockResolvedValue({ data: [{ parents: { id: "mum", profiles: { full_name: "Mum" } } }], error: null });
  repo.loadChildren.mockResolvedValue({ data: [], error: null });
  rpc.myTenantId.mockResolvedValue("tenant");
  rpc.fetchSuggestedStart.mockResolvedValue("2026-12-22");
  rpc.fetchPreviewPrice.mockResolvedValue(null);
  loadAllProducts.mockResolvedValue(CATALOGUE);
});

it("reads nothing for a role without Packages", async () => {
  access.perms.levels.packages = "none";
  const { container } = await open();
  expect(container.innerHTML).toBe("");
  expect(loadAllProducts).not.toHaveBeenCalled();
});

it.each(["edit", "view"])("leaves class types, products and thresholds to Settings, and does not fetch them (%s)", async (level) => {
  access.perms.levels.packages = level;
  await open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Packages");
  expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Who holds one"]);
  expect(screen.queryByText("Add package")).toBeNull();
  expect(repo.loadCategories).not.toHaveBeenCalled();
  expect(repo.loadLowSettings).not.toHaveBeenCalled();
});

it("lists every active package when recording a sale", async () => {
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Record a sale" }));
  expect(offered(screen.getByLabelText("Package"))).toEqual([...FAMILY, ...ONE_CHILD]);
});

it("lists every active package across a family's and a child's renewal offers", async () => {
  const row = { parent_id: "mum", parent_name: "Mum", parent_phone: null, has_open_offer: false };
  held.count = 1;
  rpc.renewalCandidates.mockResolvedValue({
    data: [{ ...row, children: "Ava, Ben", student_id: null }, { ...row, children: "Ava", student_id: "ava" }], error: null,
  });
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Generate renewal offers" }));
  await act(async () => {});
  expect(screen.getAllByRole("combobox").map(offered)).toEqual([FAMILY, ONE_CHILD]);
});

it.each([false, true])("keeps Check marked lessons but retires expiry changes only after activation (%s)", async enabled => {
  held.enabled = enabled;
  held.count = 2;
  held.rows = [false, true].map(no_expiry => ({
    id: String(no_expiry), parent_id: "mum", parent_name: "Mum", name: "Family", product_id: "Any class",
    status: "active", no_expiry, expires_on: no_expiry ? null : "2099-03-01", children: ["Ava"],
    lesson_count: 10, lessons_remaining: 3, value_remaining: 90, manual_extension_days: 0,
  }));
  await open();
  const menus = screen.getAllByRole("button", { name: "More actions" });
  expect(menus).toHaveLength(2);
  for (const [index, menu] of menus.entries()) {
    fireEvent.click(menu);
    const row = within(menu.closest("tr")!);
    expect(row.getByText("Check marked lessons")).toBeTruthy();
    expect(!!row.queryByText(index ? "Restore end date" : "Remove end date")).toBe(!enabled);
  }
  expect(screen.getAllByRole("button", { name: "Extend" })).toHaveLength(1);
});

it("explains how to stop future charges before reviewing a sale", async () => {
  held.enabled = true;
  await open();
  fireEvent.click(screen.getByRole("button", { name: "Record a sale" }));
  expect(screen.getByRole("button", { name: "Review sale" })).toBeTruthy();
  expect(screen.getByText(/close the enrolment/i)).toBeTruthy();
  fireEvent.click(screen.getByTestId("sale-carried-toggle"));
  expect(screen.getByRole("button", { name: "Review carried-over package" })).toBeTruthy();
});

it("discards an open sale when the role drops to view", async () => {
  const { rerender } = await open();
  fireEvent.click(screen.getByRole("button", { name: "Record a sale" }));
  expect(screen.getByRole("heading", { name: "Record a sale" })).toBeTruthy();
  for (const level of ["view", "edit"]) {
    access.perms.levels.packages = level;
    rerender(<PackagesPage />);
    await act(async () => {});
    expect(screen.queryByRole("heading", { name: "Record a sale" })).toBeNull();
  }
});
