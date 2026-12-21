import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { fetchLocationChoices, fetchLocationPage } from "./locations.repo";
import type { LocationColumn, LocationQuery } from "../types";

let rpc: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

beforeEach(() => {
  rpc = vi.fn();
});

const id = "16800000-0000-0000-0000-000000000001";
const row = { id, name: "Bay", address: null, notes: "Gate", sort_order: 2, active_class_count: 0, retired_class_count: 3 };
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 80, revision: "a".repeat(64), summary: { nextOrder: 94 } };
const query: LocationQuery = { search: "%_,", searchField: "all", sort: { key: "notes", dir: "desc" },
  offset: 0, limit: 50, filters: { name: [id], address: [null] } };

it("sends literal criteria for both reads and keeps counts and business-wide order", async () => {
  const rows = [{ value: null, label: "Blank" }, { value: "East", label: "East" }];
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: { ...page, total: 2, rows } });
  expect(await fetchLocationPage(query)).toMatchObject(page);
  expect(await fetchLocationChoices(query, "address")).toMatchObject({ rows, total: 2 });
  expect(rpc.mock.calls).toEqual(["", "address"].map(p_column => ["location_table", { p_query: query, p_column }]));
});

it.each([{ id: "invalid" }, { name: null }, { address: 2 }, { notes: false }, { sort_order: 1.5 },
  { active_class_count: -1 }, { retired_class_count: 0.5 }])("rejects malformed locations %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
  await expect(fetchLocationPage(query)).rejects.toThrow();
});

it.each([{ summary: null }, { summary: {} }, { summary: { nextOrder: 2.5 } }, { scopeTotal: 0 },
  { revision: "bad" }, { total: 2 }, { rows: [row, { ...row, name: "Other" }], total: 2 }])
("rejects invalid pages %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
  await expect(fetchLocationPage(query)).rejects.toThrow();
});

it.each<[LocationColumn, unknown]>([
  ["name", null], ["name", "Bay"], ["sort_order", "01"], ["active_class_count", "-1"],
  ["active_class_count", 1], ["notes", false], ["address", 1],
])("rejects invalid %s token %j", async (column, value) => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ value, label: "Bay" }] } });
  await expect(fetchLocationChoices(query, column)).rejects.toThrow();
});

it("rejects RPC errors even with valid data and no message", async () => {
  const error = { message: "", code: "42501" };
  rpc.mockResolvedValueOnce({ data: page, error })
    .mockResolvedValueOnce({ data: { ...page, rows: [{ value: id, label: "Bay" }] }, error });
  await expect(fetchLocationPage(query)).rejects.toThrow(/\S/);
  await expect(fetchLocationChoices(query, "name")).rejects.toThrow(/\S/);
});
