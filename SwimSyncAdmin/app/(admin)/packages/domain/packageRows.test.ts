import { lessonsLeft } from "../constants";
import { describe, expect, it } from "vitest";
import {
  mapCategories,
  childOptionsByParent,
  mapParents,
  activeProducts,
  refundState,
} from "./packageRows";
import type { LiveRefund, Purchase } from "../types";

describe("mapCategories", () => {
  it("counts classes from the embedded array and defaults nulls", () => {
    const [c] = mapCategories([
      { id: "c1", name: "Squad", classes: [{ id: "x" }, { id: "y" }] },
    ] as any);
    expect(c).toMatchObject({
      id: "c1",
      name: "Squad",
      class_count: 2,
      default_product_id: null,
      default_capacity: null,
    });
  });
  it("is empty for null", () => {
    expect(mapCategories(null)).toEqual([]);
  });
});

describe("lessonsLeft", () => {
  it("floors whole lessons, and never loses one to a float remainder", () => {
    expect(lessonsLeft(180, 30)).toBe(6);
    expect(lessonsLeft(179.99, 30)).toBe(5);
    expect(lessonsLeft(99.99, 33.33)).toBe(3);
    expect(lessonsLeft(0.3, 0.1)).toBe(3);
  });
  it("is 0 for an empty balance or a zero rate", () => {
    expect(lessonsLeft(0, 30)).toBe(0);
    expect(lessonsLeft(100, 0)).toBe(0);
  });
});

describe("mapParents", () => {
  it("drops rows with no parent id", () => {
    const out = mapParents([
      { parents: { id: "p1", profiles: { full_name: "Mum" } } },
      { parents: null },
    ] as any);
    expect(out).toEqual([{ id: "p1", name: "Mum" }]);
  });
  it("tells two families with one name apart by email", () => {
    const parent = (id: string, full_name: string | null, email: string) => ({ parents: { id, profiles: { full_name, email } } });
    expect(mapParents([parent("p1", "Mei Lin", "m1@x.test"), parent("p2", "Mei Lin", "m2@x.test"), parent("p3", null, "z@x.test")] as any).map((p) => p.name))
      .toEqual(["Mei Lin · m1@x.test", "Mei Lin · m2@x.test", "z@x.test"]);
  });
});

describe("childOptionsByParent", () => {
  const row = (parent_id: string, id: string, date_of_birth: string | null, is_active = true) =>
    ({ parent_id, students: { id, full_name: "Ethan Tan", date_of_birth, is_active } });
  it("adds a birthday only when one family has two active children with the same name", () => {
    const out = childOptionsByParent([row("p1", "a", "2020-11-30"), row("p1", "b", "2019-02-03"), row("p2", "c", null), row("p2", "d", null, false)] as any);
    expect(out.get("p1")).toEqual([{ id: "b", name: "Ethan Tan · born 3 Feb 2019" }, { id: "a", name: "Ethan Tan · born 30 Nov 2020" }]);
    expect(out.get("p2")).toEqual([{ id: "c", name: "Ethan Tan" }]);
  });
});

describe("activeProducts", () => {
  it("keeps only is_active", () => {
    const out = activeProducts([
      { id: "a", is_active: true } as any,
      { id: "b", is_active: false } as any,
    ], true);
    expect(out.map((p) => p.id)).toEqual(["a"]);
  });
});

describe("refundState", () => {
  const base = {
    id: "k1",
    status: "cancelled",
    confirmed_at: "2026-09-16T05:46:00Z",
    amount_payable: 350,
  } as Purchase;
  const none = new Map<string, LiveRefund>();
  const withRefund = new Map<string, LiveRefund>([
    ["k1", { id: "r1", parent_package_id: "k1", amount: 100, refunded_on: "2026-09-20", note: null }],
  ]);

  it("a cancelled, paid package with no refund can be refunded — only with packages:edit", () => {
    expect(refundState(base, none, true)).toBe("can_record");
    expect(refundState(base, none, false)).toBe("none");
  });
  it("a recorded refund shows, reversible only with packages:edit", () => {
    expect(refundState(base, withRefund, true)).toBe("recorded");
    expect(refundState(base, withRefund, false)).toBe("recorded_readonly");
  });
  it("an active package, a declined request (never paid) and a S$0 package offer nothing", () => {
    expect(refundState({ ...base, status: "active" }, none, true)).toBe("none");
    expect(refundState({ ...base, confirmed_at: null }, none, true)).toBe("none");
    expect(refundState({ ...base, amount_payable: 0 }, none, true)).toBe("none");
  });
  it("fails CLOSED when refunds could not be loaded — never a Record button", () => {
    expect(refundState(base, null, true)).toBe("none");
  });
});
