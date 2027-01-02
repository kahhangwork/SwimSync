import { expect, it } from "vitest";
import { childLessonsBought, familyLessonsBought, type PackageSize } from "./packageSizes";

const today = "2026-12-23";
const size = (patch: Partial<PackageSize> = {}): PackageSize => ({
  id: "a", parentId: "p", tenantId: "t", studentId: null, categoryId: "group",
  startsOn: "2026-01-01", expiresOn: null, bought: 10, left: 7, ...patch,
});
const cover = (lessonsRemaining: number | null, packageId: string | null = "a") =>
  ({ parentId: "p", tenantId: "t", packageId, lessonsRemaining });
const child = (sizes: PackageSize[], shown: number | null, packageId?: string | null) =>
  childLessonsBought(sizes, today, "kid", cover(shown, packageId));
const family = (sizes: PackageSize[], shown: number | null) => familyLessonsBought(sizes, today, "p", "t", shown);

it("adds up what the family bought, unexpired only, started or not", () => {
  const sizes = [
    size(), size({ id: "b", expiresOn: today, bought: 5, left: 5 }),
    size({ id: "later", startsOn: "2027-01-01", bought: 20, left: 20 }),
    size({ id: "kid's", studentId: "sister", bought: 8, left: 1 }),
    size({ id: "old", expiresOn: "2026-12-22", bought: 100, left: 3 }),
    size({ id: "other family", parentId: "q", bought: 50 }),
    size({ id: "other school", tenantId: "u", bought: 50 }),
  ];
  expect(family(sizes, 33)).toBe(43);
});

it.each([[[size()], 6], [[size()], 8], [[size()], null], [[], 0]] as [PackageSize[], number | null][])(
  "gives a family no maximum when its packages do not add up to what is shown: %j %s", (sizes, shown) => {
    expect(family(sizes, shown)).toBeNull();
  });

it("adds up what a child can use: shared or the child's own, started and unexpired", () => {
  const sizes = [
    size(), size({ id: "own", studentId: "kid", bought: 5, left: 2 }),
    size({ id: "sister's", studentId: "sister", bought: 8, left: 8 }),
    size({ id: "old", expiresOn: "2026-12-22", bought: 30, left: 4 }),
    size({ id: "later", startsOn: "2026-12-24", bought: 20, left: 20 }),
    size({ id: "other family", parentId: "q" }),
    size({ id: "other school", tenantId: "u" }),
  ];
  expect(child(sizes, 9)).toBe(15);
});

it("counts a package that starts or ends today", () => {
  expect(child([size({ startsOn: today, expiresOn: today })], 7)).toBe(10);
});

it("leaves out a package for another class type, whose lessons are not in the number shown", () => {
  expect(child([size(), size({ id: "private", categoryId: "private", bought: 4, left: 4 })], 7)).toBe(10);
});

it("counts a used-up package of the same class type with the one in use", () => {
  const sizes = [size(), size({ id: "used", left: 0 }), size({ id: "private", categoryId: "private", bought: 4, left: 4 })];
  expect(child(sizes, 7)).toBe(20);
});

it("gives no maximum when a used-up package of another class type may or may not count", () => {
  expect(child([size(), size({ id: "private", categoryId: "private", bought: 4, left: 0 })], 7)).toBeNull();
});

it("gives a child no maximum when nothing adds up to what is shown", () => {
  expect(child([size()], 6)).toBeNull();
  expect(child([size()], null)).toBeNull();
  expect(child([], 0, null)).toBeNull();
  expect(child([size({ id: "sister's", studentId: "sister" })], 7)).toBeNull();
});
