import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NO_ACCESS, type Grid } from "@/lib/permissions";
import { todayInSg } from "@/lib/lessonDates";

type Row = Record<string, unknown>;
type Failure = { code: string; message: string };
type Write = [table: string, action: string, payload: Row, filters: Row];

const { db, access } = vi.hoisted(() => {
  const db = {
    tables: {} as Record<string, Row[]>,
    writes: [] as Write[],
    reads: [] as [table: string, columns: string][],
    refuse: null as Failure | null,
    unreadable: "",
    beforeWrite: () => {},
    from(table: string) {
      const filters: Row = {};
      let [first, last] = [0, 999];
      let action = "";
      let payload: Row = {};
      const matches = (row: Row) => Object.entries(filters).every(([k, v]) => (row[k] ?? null) === v);
      const answer = () => {
        if (!action) {
          if (db.unreadable === table) return { data: null, count: null, error: { code: "", message: "offline" } };
          const rows = db.tables[table].filter(matches);
          return { data: rows.slice(first, last + 1), count: rows.length, error: null };
        }
        db.beforeWrite();
        db.writes.push([table, action, payload, filters]);
        if (db.refuse) return { data: null, error: db.refuse, status: 409 };
        const hit = db.tables[table].filter(matches);
        if (action === "insert") db.tables[table].unshift({ id: `new-${db.writes.length}`, classes: [], ...payload });
        else if (!hit.length) return { data: null, error: { code: "PGRST116", message: "no rows" }, status: 406 };
        else if (action === "update") hit.forEach((row) => Object.assign(row, payload));
        else db.tables[table] = db.tables[table].filter((row) => !hit.includes(row));
        return { data: hit[0] ?? null, error: null, status: 200 };
      };
      const change = (name: string) => (next: Row = {}) => { action = name; payload = next; return chain; };
      const where = (key: string, value: unknown) => { filters[key] = value; return chain; };
      const chain = {
        select: (columns = "") => { if (!action) db.reads.push([table, columns]); return chain; }, order: () => chain, single: () => chain, lte: () => chain, eq: where, is: where,
        range: (from: number, to: number) => { [first, last] = [from, to]; return chain; },
        insert: change("insert"), update: change("update"), delete: change("delete"),
        then: (resolve: (result: unknown) => void) => resolve(answer()),
      };
      return chain;
    },
  };
  return { db, access: { status: "ready", userId: "u1", tenantId: "t1", isOwner: false, perms: { levels: {} as Grid } } };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/supabase", () => ({ supabase: { from: db.from } }));
const terms = vi.hoisted(() => vi.fn());
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: terms }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => access }));

import ClassTypesPage from "./page";

const type = (id: string, name: string, more: Row = {}) =>
  ({ id, tenant_id: "t1", name, default_capacity: null, default_product_id: null, classes: [], ...more });
const pack = (id: string, name: string, category_id: string | null, is_active = true) => ({
  id, tenant_id: "t1", name, category_id, is_active, lesson_count: 10, validity_weeks: 12, no_expiry: false,
});

beforeEach(() => {
  terms.mockResolvedValue({ data: { enabled: false }, error: null });
  sessionStorage.clear();
  db.tables = {
    class_categories: [type("grp", "Group", { default_capacity: 6, default_product_id: "ten", classes: [{ id: "a" }, { id: "b" }] }), type("sqd", "Squad")],
    trial_rates: [{ id: "r1", tenant_id: "t1", category_id: "grp", rate: 25 }, { id: "r0", tenant_id: "t1", category_id: "grp", rate: 20 }],
    package_products: [pack("ten", "10 group lessons", "grp"), pack("any", "Any 5", null), pack("sq", "Squad 8", "sqd"), pack("old", "Old 4", null, false)],
  };
  db.writes = [];
  db.reads = [];
  db.refuse = null;
  db.unreadable = "";
  db.beforeWrite = () => {};
  access.perms.levels = { ...NO_ACCESS, operations: "edit", pricing: "edit" };
});

const settle = () => act(() => new Promise((r) => setTimeout(r, 0)));
async function open(levels: Partial<Grid> = {}) {
  access.perms.levels = { ...access.perms.levels, ...levels };
  const page = render(<ClassTypesPage />);
  await settle();
  return page;
}
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const off = (label: string) => field(label).matches(":disabled");
const enter = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });
async function press(name: string, area: HTMLElement = document.body) {
  fireEvent.click(within(area).getByRole("button", { name }));
  await settle();
}
const row = (name: string) => screen.getAllByRole("row").find((r) => r.textContent?.startsWith(name))!;

it("shows each class type's values, and warns about one with no trial price", async () => {
  await open();
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Class types");
  expect(screen.getByTestId("list-count").textContent).toBe("Total class types: 2");
  expect([field("Most students in Group").value, field("New trial price for Group").value, field("Package to offer for Group").value]).toEqual(["6", "25", "ten"]);
  expect(within(row("Group")).getByText("S$25.00")).toBeTruthy();
  expect(within(row("Group")).getByText("2")).toBeTruthy();
  expect(within(row("Squad")).getByText("Not set, uses the class price")).toBeTruthy();
  expect(screen.getByText(/you can't remove it once it is set/)).toBeTruthy();
});

it("writes nothing when nothing changed", async () => {
  await open();
  expect(screen.queryByTestId("save-bar")).toBeNull();
  enter("Most students in Group", "7");
  enter("Most students in Group", "6");
  expect(screen.queryByTestId("save-bar")).toBeNull();
  expect(db.writes).toEqual([]);
});

it("saves only the most students when only that changed", async () => {
  await open();
  enter("Most students in Group", "8");
  await press("Save changes");
  expect(screen.getByText("Saved")).toBeTruthy();
  expect(db.writes).toEqual([["class_categories", "update", { default_capacity: 8 }, { tenant_id: "t1", id: "grp", default_capacity: 6 }]]);
});

it("adds one price row, for the type whose price changed, and shows the new price", async () => {
  await open();
  enter("New trial price for Squad", "30.5");
  await press("Save changes");
  expect(screen.getByText("Saved")).toBeTruthy();
  expect(db.writes).toEqual([["trial_rates", "insert",
    { tenant_id: "t1", category_id: "sqd", rate: 30.5, effective_from: todayInSg(), created_by: "u1" }, {}]]);
  expect(within(row("Squad")).getByText("S$30.50")).toBeTruthy();
});

it("saves the package to offer over the value it saw", async () => {
  await open();
  enter("Package to offer for Squad", "sq");
  await press("Save changes");
  expect(db.writes).toEqual([["class_categories", "update", { default_product_id: "sq" }, { tenant_id: "t1", id: "sqd", default_product_id: null }]]);
});

it("lets front desk change the most students but not the price", async () => {
  await open({ pricing: "none" });
  expect([off("New trial price for Group"), off("Most students in Group"), off("Package to offer for Group")]).toEqual([true, false, false]);
  expect(screen.getByRole("button", { name: "Add class type" })).toBeTruthy();
});

it("lets a pricing-only role change the price and nothing else", async () => {
  await open({ operations: "view" });
  expect([off("New trial price for Group"), off("Most students in Group"), off("Package to offer for Group")]).toEqual([false, true, true]);
  expect(screen.queryByRole("button", { name: "Add class type" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Remove Group" })).toBeNull();
});

it("shows a view-only role every value, disabled", async () => {
  await open({ operations: "view", pricing: "view" });
  expect(field("Most students in Group").value).toBe("6");
  expect([off("New trial price for Group"), off("Most students in Group"), off("Package to offer for Group")]).toEqual([true, true, true]);
});

it("says a price already changed today has to wait until tomorrow", async () => {
  await open();
  db.refuse = { code: "23505", message: "duplicate key" };
  enter("New trial price for Group", "28");
  await press("Save changes");
  expect(screen.getByRole("alert").textContent).toBe(
    "Not saved: Trial price for Group (This price was already changed today. You can change it again tomorrow.)");
});

it.each([
  ["", "A trial price can't be removed once it is set. Enter a price for Group."],
  ["0", "The trial price for Group must be more than zero."],
  ["12.345", "Enter the trial price for Group with no more than 2 decimals."],
])("refuses the price %j", async (value, message) => {
  await open();
  enter("New trial price for Group", value);
  await press("Save changes");
  expect(screen.getByRole("alert").textContent).toBe(message);
  expect(db.writes).toEqual([]);
});

it("asks when someone else changed the same value before the save", async () => {
  await open();
  enter("New trial price for Group", "28");
  db.tables.trial_rates.unshift({ id: "r2", tenant_id: "t1", category_id: "grp", rate: 27 });
  await press("Save changes");
  expect(screen.getByText("Someone else changed this")).toBeTruthy();
  expect(screen.getByText("Saved now: S$27.00")).toBeTruthy();
  expect(db.writes).toEqual([]);
});

it("asks when someone else changed it during the save", async () => {
  await open();
  enter("Most students in Group", "8");
  db.beforeWrite = () => { db.tables.class_categories[0].default_capacity = 9; };
  await press("Save changes");
  expect(screen.getByText("Saved now: 9")).toBeTruthy();
  expect(db.tables.class_categories[0].default_capacity).toBe(9);
});

it("asks when someone else set today's price during the save", async () => {
  await open();
  enter("New trial price for Group", "28");
  db.refuse = { code: "23505", message: "duplicate key" };
  db.beforeWrite = () => { db.tables.trial_rates.unshift({ id: "r2", tenant_id: "t1", category_id: "grp", rate: 27 }); };
  await press("Save changes");
  expect(screen.getByText("Saved now: S$27.00")).toBeTruthy();
  expect(screen.getByText("Yours: S$28.00")).toBeTruthy();
});

it("offers packages for that type or for every type, and still names one no longer sold", async () => {
  db.tables.class_categories[1].default_product_id = "old";
  await open();
  const options = (label: string) => [...field(label).querySelectorAll("option")].map((o) => o.textContent);
  expect(options("Package to offer for Group")).toEqual(["None", "10 group lessons", "Any 5"]);
  expect(options("Package to offer for Squad")).toEqual(["None", "Old 4 (no longer sold)", "Any 5", "Squad 8"]);
});

it.each([["none", ""], ["view", " at S$45.00"]] as const)("with Packages %s, tells same-name packages apart as '10 lessons%s'", async (packages, price) => {
  db.tables.package_products = [
    { ...pack("now", "Ten", "grp"), rate_per_lesson: 45 }, { ...pack("was", "Ten", "grp", false), lesson_count: 5, rate_per_lesson: 40 },
  ].map(({ rate_per_lesson, ...row }) => (price ? { ...row, rate_per_lesson } : row));
  await open({ packages });
  expect([...field("Package to offer for Squad").querySelectorAll("option")].map((o) => o.textContent)).toEqual(["None"]);
  expect([...field("Package to offer for Group").querySelectorAll("option")].map((o) => o.textContent))
    .toContain(`Ten · 10 lessons${price}, 12 weeks`);
  const read = db.reads.filter(([table]) => table === "package_products").map(([, columns]) => columns.includes("rate_per_lesson"));
  expect(read).toEqual([packages === "view"]);
});

it("keeps the other cells usable when packages can't be read", async () => {
  db.unreadable = "package_products";
  await open();
  expect(screen.getByRole("alert").textContent).toMatch(/Could not load packages/);
  expect(off("Package to offer for Group")).toBe(true);
  enter("Most students in Group", "8");
  await press("Save changes");
  expect(db.writes).toHaveLength(1);
  db.unreadable = "";
  await press("Retry");
  expect(screen.queryByRole("alert")).toBeNull();
  expect(off("Package to offer for Group")).toBe(false);
});

it("doesn't save a kept package choice while packages can't be read", async () => {
  await open();
  const choice = screen.getByLabelText("Package to offer for Group") as HTMLSelectElement;
  fireEvent.change(choice, { target: { value: [...choice.options].at(-1)!.value } });
  cleanup();
  db.unreadable = "package_products";
  await open();
  enter("Most students in Group", "8");
  await press("Save changes");
  expect(db.writes).toHaveLength(1);
  expect(JSON.stringify(db.writes)).toContain("default_capacity");
});

it("says so when class types can't be read", async () => {
  db.unreadable = "class_categories";
  await open();
  expect(screen.getByRole("alert").textContent).toMatch(/Could not load class types/);
  expect(screen.queryByTestId("list-count")).toBeNull();
  db.unreadable = "";
  await press("Retry");
  expect(row("Group")).toBeTruthy();
});

it("adds a class type at once and keeps unsaved changes", async () => {
  await open();
  enter("Most students in Group", "8");
  await press("Add class type");
  enter("Name", "  Private ");
  await press("Add");
  expect(db.writes).toEqual([["class_categories", "insert", { name: "Private", tenant_id: "t1" }, {}]]);
  expect(row("Private")).toBeTruthy();
  expect(field("Most students in Group").value).toBe("8");
  expect(screen.getByText("Unsaved changes")).toBeTruthy();
});

it("says when a class type already has that name", async () => {
  await open();
  await press("Add class type");
  enter("Name", "Group");
  db.refuse = { code: "23505", message: "duplicate key" };
  await press("Add");
  expect(screen.getByRole("alert").textContent).toBe('You already have a class type called "Group".');
  expect(field("Name").value).toBe("Group");
});

it("removes a class type at once, after asking", async () => {
  await open();
  await press("Remove Squad");
  expect(db.writes).toEqual([]);
  await press("Remove");
  expect(db.writes).toEqual([["class_categories", "delete", {}, { tenant_id: "t1", id: "sqd" }]]);
  expect(screen.queryByLabelText("Most students in Squad")).toBeNull();
});

it("says why a class type in use can't be removed", async () => {
  await open();
  await press("Remove Group");
  db.refuse = { code: "23503", message: "foreign key" };
  await press("Remove");
  expect(screen.getByRole("alert").textContent).toBe('"Group" is still used by a class, package, trial price or booking, so it can\'t be removed.');
  expect(row("Group")).toBeTruthy();
});

it("points to the first class type when there are none", async () => {
  db.tables.class_categories = [];
  await open();
  expect(screen.getByText("No class types yet")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Add class type" })).toBeTruthy();
});

it.each([
  ["off", { data: { enabled: false }, error: null }, false],
  ["never set", { data: null, error: null }, false],
  ["on", { data: { enabled: true }, error: null }, true],
  ["unreadable", { data: null, error: { message: "down" } }, true],
])("offers a package with no end date unless missed lessons aren't charged: %s", async (_state, reply, offered) => {
  terms.mockResolvedValue(reply);
  db.tables.package_products.push({ ...pack("open", "Open 5", null), no_expiry: true });
  db.tables.class_categories[1] = type("sqd", "Squad", { default_product_id: "open" });
  await open();
  const names = (label: string) => [...field(label).querySelectorAll("option")].map((o) => o.textContent);
  expect(names("Package to offer for Group").includes("Open 5")).toBe(offered);
  expect(names("Package to offer for Squad").includes(offered ? "Open 5" : "Open 5 (not on sale)")).toBe(true);
  expect(screen.queryAllByText(/Couldn.t check whether you charge for missed lessons/)).toHaveLength(_state === "unreadable" ? 1 : 0);
});

it.each([[false, "ten"], [true, "open"]])("a package chosen earlier can't be saved once it is off sale (charging %s)", async (enabled, kept) => {
  terms.mockResolvedValue({ data: { enabled }, error: null });
  db.tables.package_products.push({ ...pack("open", "Open 5", null), no_expiry: true });
  sessionStorage.setItem("swimsync-settings:u1:t1:class-types", JSON.stringify({
    "grp.product": { base: { "grp.product": "ten" }, mine: { "grp.product": "open" } },
  }));
  await open();
  await press("Save changes");
  expect(db.tables.class_categories[0].default_product_id).toBe(kept);
  expect(screen.queryAllByText(/Open 5 isn.t on sale, because/)).toHaveLength(enabled ? 0 : 1);
});
