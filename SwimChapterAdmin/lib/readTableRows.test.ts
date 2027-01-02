import { describe, expect, it, vi } from "vitest";

import { readTableRows } from "./readTableRows";

const identity = (row: { id: string }) => row.id;
const rows = Array.from({ length: 1001 }, (_, i) => ({ id: String(i) }));

describe("readTableRows", () => {
  it.each([0, 1000, 1001])("reads exactly %i rows using inclusive ranges", async count => {
    const data = rows.slice(0, count);
    const load = vi.fn(async (from: number, to: number) => ({
      data: data.slice(from, to + 1), count, error: null,
    }));
    await expect(readTableRows(load, identity)).resolves.toEqual(data);
    const ranges = [[0, 999], [1000, 1999]];
    expect(load.mock.calls).toEqual(count > 1000 ? [...ranges, ...ranges] : [[0, 999]]);
  });

  it("rejects a changed ID between passes even when both counts agree", async () => {
    const last = { data: [{ id: "1001" }], count: 1001, error: null };
    const load = vi.fn()
      .mockResolvedValueOnce({ data: rows.slice(0, 1000), count: 1001, error: null })
      .mockResolvedValueOnce(last)
      .mockResolvedValueOnce({ data: [...rows.slice(0, 999), rows[1000]], count: 1001, error: null })
      .mockResolvedValueOnce(last);
    await expect(readTableRows(load, identity)).rejects.toThrow();
  });

  it.each([
    ["missing count", null],
    ["short page", 2],
    ["more rows than counted", 0],
  ] as const)("rejects a %s response", async (_, count) => {
    await expect(readTableRows(async () => ({
      data: [rows[0]], error: null, count,
    }), identity)).rejects.toThrow();
  });

  it.each([
    ["count drift", { data: [rows[1000], { id: "1001" }], count: 1002, error: null }],
    ["duplicate ID", { data: [rows[0]], count: 1001, error: null }],
    ["truncation", { data: [], count: 1001, error: null }],
    ["query error", { data: null, count: null, error: { message: "second page failed" } }],
  ] as const)("rejects %s on the second page", async (_, second) => {
    const load = vi.fn()
      .mockResolvedValueOnce({ data: rows.slice(0, 1000), count: 1001, error: null })
      .mockResolvedValueOnce(second);
    await expect(readTableRows(load, identity)).rejects.toThrow(second.error?.message);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
