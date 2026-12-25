import { beforeEach, expect, it, vi } from "vitest";

const { calls, from } = vi.hoisted(() => {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "update", "eq", "is"]) chain[name] = (...args: unknown[]) => { calls.push([name, ...args]); return chain; };
  chain.single = async () => { calls.push(["single"]); return { data: "row", error: null }; };
  return { calls, from: (table: string) => { calls.push(["from", table]); return chain; } };
});
vi.mock("@/lib/supabase", () => ({ supabase: { from } }));

import type { Product } from "@/app/(admin)/packages/types";
import { defaultChoices, packageExample, packageSettings } from "./packageSettings";
import type { PackageSettings } from "../types";

const product = (id: string, over: Partial<Product> = {}): Product => ({
  id, name: `Pack ${id}`, category_id: null, category_name: null, lesson_count: 10, rate_per_lesson: 30,
  validity_weeks: 12, no_expiry: false, is_active: true, holder_count: 0, single_child: false, ...over,
});
const products = [
  product("any"), product("squad", { category_id: "c1", category_name: "Squad" }), product("old", { is_active: false }),
];
const spec = packageSettings(products, true);
const columns = "default_package_product_id, low_package_lessons, package_expiry_warning_days, holiday_extension_days";
const now: PackageSettings = {
  default_package_product_id: null, low_package_lessons: 2, package_expiry_warning_days: 14, holiday_extension_days: 7,
};

beforeEach(() => { calls.length = 0; });

it.each<[Partial<PackageSettings>]>([
  [{}], [{ low_package_lessons: 0, package_expiry_warning_days: 0, holiday_extension_days: 0 }], [{ holiday_extension_days: 90 }],
])("accepts %j", (patch) => expect(spec.check({ ...now, ...patch })).toBeNull());

it.each<[keyof PackageSettings, number | null, RegExp]>([
  ...[null, NaN, -1, 1.5].flatMap((n): [keyof PackageSettings, number | null, RegExp][] => [
    ["low_package_lessons", n, /lessons left/],
    ["package_expiry_warning_days", n, /days before the end date/],
    ["holiday_extension_days", n, /from 0 to 90/],
  ]),
  ["holiday_extension_days", 91, /from 0 to 90/],
])("refuses %s of %s and shows no example", (key, value, message) => {
  expect(spec.check({ ...now, [key]: value })).toMatch(message);
  expect(packageExample({ ...now, [key]: value })).toBeNull();
});

it("offers active packages for all classes, and still names a retired current one", () => {
  expect(defaultChoices(products, null, true)).toEqual([{ id: "any", name: "Pack any" }]);
  expect(defaultChoices(products, "old", true).map((c) => c.name)).toEqual(["Pack any", "Pack old (retired)"]);
  expect(defaultChoices([], "any", true)).toEqual([{ id: "any", name: "Current package" }]);
});

it("leaves out packages with no end date only when missed lessons aren't charged", () => {
  const list = [product("any"), product("open", { no_expiry: true })];
  const names = (current: string | null, charging: boolean | null) => defaultChoices(list, current, charging).map((c) => c.name);
  expect([names(null, true), names(null, null), names(null, false), names("open", false)])
    .toEqual([["Pack any", "Pack open"], ["Pack any", "Pack open"], ["Pack any"], ["Pack any", "Pack open (not on sale)"]]);
});

it.each<[Partial<PackageSettings>, string]>([
  [{}, "A package is running low with 2 lessons or fewer left, or within 14 days of its end date. A cancelled holiday adds 7 days to each affected package."],
  [{ low_package_lessons: 1, package_expiry_warning_days: 1, holiday_extension_days: 1 },
    "A package is running low with 1 lesson or fewer left, or within 1 day of its end date. A cancelled holiday adds 1 day to each affected package."],
  [{ low_package_lessons: 0, package_expiry_warning_days: 0, holiday_extension_days: 0 },
    "A package is running low with no lessons left, or on its last day. A cancelled holiday adds no days to each affected package."],
])("example for %j", (patch, sentence) => expect(packageExample({ ...now, ...patch })).toBe(sentence));

it("describes each value in plain words", () => {
  const { describe } = spec;
  expect([null, "any", "old", "gone"].map((id) => describe("default_package_product_id", id)))
    .toEqual(["None", "Pack any", "Pack old (retired)", "Another package"]);
  expect([describe("low_package_lessons", 1), describe("package_expiry_warning_days", 14), describe("holiday_extension_days", null)])
    .toEqual(["1 lesson", "14 days", "None"]);
});

it("saves each of the four columns on its own", () => {
  expect(spec.groups).toEqual(columns.split(", ").map((column) => [column]));
  expect([spec.id, spec.area]).toEqual(["packages", "packages"]);
});

it("loads the business's four columns", async () => {
  await spec.load("t1");
  expect(calls).toEqual([["from", "tenants"], ["select", columns], ["eq", "id", "t1"], ["single"]]);
});

it("saves exactly the patch it is given, only over the value it saw", async () => {
  await spec.save("t1", { default_package_product_id: "any" }, { default_package_product_id: null });
  expect(calls).toEqual([["from", "tenants"], ["update", { default_package_product_id: "any" }], ["eq", "id", "t1"],
    ["is", "default_package_product_id", null], ["select", columns], ["single"]]);
});

it.each([
  ["refuses a new choice that isn't on sale", [product("open", { name: "Open", no_expiry: true })], false, null, "Open isn't on sale, because you don't charge for missed lessons. Choose another default package."],
  ["keeps one that was already saved", [product("open", { no_expiry: true })], false, "open", null],
  ["allows it while the school charges", [product("open", { no_expiry: true })], true, null, null],
  ["refuses a restored choice while the list isn't loaded", [], false, null, "The package list hasn't loaded, so the default package can't be checked. Reload the page and save again."],
  ["keeps the saved one while the list isn't loaded", [], false, "open", null],
])("%s", (_name, list, charging, saved, refusal) => {
  const { checkChange } = packageSettings(list, charging);
  expect(checkChange?.({ ...now, default_package_product_id: "open" }, { ...now, default_package_product_id: saved })).toBe(refusal);
});
