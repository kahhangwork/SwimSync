import { expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import { classTypeSettings, packageChoices } from "./classTypeSettings";

const group = { id: "grp", name: "Group", default_capacity: 6, default_product_id: null, class_count: 1 };
const spec = classTypeSettings([group], [{ id: "ten", name: "10 lessons", category_id: null, is_active: true, lesson_count: 10, validity_weeks: 12, no_expiry: false }], "u1");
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
  expect(packageChoices(null, "grp", "ten")).toEqual([{ id: "ten", label: "Could not load" }]);
});
