import { expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { classTypeSettings, packageChoices } from "./classTypeSettings";

const group = { id: "grp", name: "Group", default_capacity: 6, default_product_id: null, class_count: 1 };
const spec = classTypeSettings([group], [{ id: "ten", name: "10 lessons", category_id: null, is_active: true, lesson_count: 10, validity_weeks: 12, no_expiry: false }], "u1", true);
const values = { "grp.capacity": 6, "grp.product": null, "grp.price": 25, "grp.now": 25 };

it.each([
  [{}], [{ "grp.capacity": null }], [{ "grp.capacity": 32_767 }], [{ "grp.price": 0.01 }], [{ "grp.price": 19.99 }],
  [{ "grp.price": null, "grp.now": null }],
])("accepts %j", (patch) => expect(spec.check({ ...values, ...patch })).toBeNull());

it.each([
  [{ "grp.capacity": 0 }, /1 or more/], [{ "grp.capacity": 1.5 }, /1 or more/], [{ "grp.capacity": NaN }, /1 or more/],
  [{ "grp.capacity": 32_768 }, /too large/], [{ "grp.price": -1 }, /more than zero/], [{ "grp.price": NaN }, /more than zero/],
  [{ "grp.price": Infinity }, /decimals|too large/], [{ "grp.price": 100_000_000 }, /too large/],
])("refuses %j", (patch, message) => expect(spec.check({ ...values, ...patch })).toMatch(message));

it("keeps every cell in its own group, with the price under Pricing", () => {
  expect(spec.groups).toEqual([["grp.capacity"], ["grp.product"], ["grp.price"]]);
  expect(spec.groups.flat().map((key) => spec.areaOf!(key))).toEqual(["operations", "operations", "pricing"]);
});

it("describes each value in plain words", () => {
  const { describe } = spec;
  expect([describe("grp.capacity", null), describe("grp.capacity", 6)]).toEqual(["No limit", "6"]);
  expect([describe("grp.price", null), describe("grp.price", 25)]).toEqual(["Not set", "S$25.00"]);
  expect([describe("grp.product", null), describe("grp.product", "ten"), describe("grp.product", "gone")]).toEqual(["None", "10 lessons", "Another package"]);
  expect(describe("grp.capacity", undefined as never)).toBe("This class type was removed");
});

it("never calls a package None when packages could not be read", () => {
  expect(packageChoices(null, "grp", "ten", true)).toEqual([{ id: "ten", label: "Could not load" }]);
});

it.each([
  ["refuses a new choice that isn't on sale", false, null, "Open isn't on sale, because you don't charge for missed lessons. Choose another package for Group."],
  ["keeps one that was already saved", false, "open", null],
  ["refuses nothing while the rule can't be read", null, null, null],
  ["allows it while the school charges", true, null, null],
])("%s", (_name, charging, saved, refusal) => {
  const open = { id: "open", name: "Open", category_id: null, is_active: true, lesson_count: 10, validity_weeks: 12, no_expiry: true };
  const { checkChange } = classTypeSettings([group], [open], "u1", charging);
  expect(checkChange?.({ ...values, "grp.product": "open" }, { ...values, "grp.product": saved })).toBe(refusal);
});
