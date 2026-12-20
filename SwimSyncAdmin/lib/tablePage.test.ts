import { describe, expect, it } from "vitest";
import { changeCriteria, pageRange } from "./tablePage";
import type { TableQuery } from "./tableQuery";

describe("changeCriteria", () => {
  type Query = TableQuery<"age" | "gender", "age"> & { search: string };
  const query: Query = {
    search: "a",
    filters: { age: ["7"], gender: ["F"] },
    sort: { key: "age", dir: "asc" },
    offset: 100,
    limit: 50,
  };

  const patches: Partial<Omit<Query, "offset">>[] = [
    { search: "b" },
    { sort: { key: "age", dir: "desc" } },
    { filters: { age: ["8"] } },
    { filters: {} },
    { limit: 25 },
    { search: "a" },
  ];

  it.each(patches)("resets the page and replaces only patched criteria for %j", patch => {
    const before = structuredClone(query);
    expect(changeCriteria(query, patch)).toStrictEqual({ ...before, ...patch, offset: 0 });
    expect(query).toStrictEqual(before);
  });
});

describe("pageRange", () => {
  it("accepts an exclusive end exactly at the safe integer boundary", () => {
    const total = Number.MAX_SAFE_INTEGER;
    const offset = total - 1;
    expect(pageRange({ offset, limit: 1 }, total)).toStrictEqual({
      offset, from: total, to: total, total,
    });
  });

  it.each([
    [50, 50, 0, 0, 0, 0],
    [0, 1, 1, 0, 1, 1],
    [50, 50, 151, 50, 51, 100],
    [1000, 1000, 1001, 1000, 1001, 1001],
    [100, 50, 100, 50, 51, 100],
    [150, 50, 53, 50, 51, 53],
  ])("displays offset %i with limit %i and total %i", (offset, limit, total, start, from, to) => {
    expect(pageRange({ offset, limit }, total)).toStrictEqual({ offset: start, from, to, total });
  });

  it.each([
    [-10, 10, 1],
    [1.5, 1, 1],
    [11, 10, 0],
    [Number.MAX_SAFE_INTEGER, 1, 1],
    [Number.MAX_SAFE_INTEGER + 1, 1, 1],
    [0, 0, 1],
    [0, 1.5, 1],
    [0, 1001, 1],
    [0, 10, -1],
    [0, 10, 1.5],
    [0, 10, Number.MAX_SAFE_INTEGER + 1],
  ])("rejects offset %i with limit %i and total %i", (offset, limit, total) => {
    expect(() => pageRange({ offset, limit }, total)).toThrow(RangeError);
  });
});
