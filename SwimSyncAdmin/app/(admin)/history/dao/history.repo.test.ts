import { beforeEach, expect, it, type Mock, vi } from "vitest";
import type { HistoryColumn, HistoryQuery, HistoryScope } from "../types";
import { fetchHistoryChoices, fetchHistoryPage } from "./history.repo";

let rpc: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));
beforeEach(() => {
  rpc = vi.fn();
});

const id = "16950000-0000-0000-0000-000000000001";
const row = {
  id, created_at: "2028-02-29T23:59:59.999999+08:00", actor_id: id, actor_name: null,
  action: "edit", entity_type: "Class", entity_id: id, old_value: null, new_value: { title: "Lane" },
};
const page = { rows: [row], total: 1, scopeTotal: 1, offset: 0, revision: "a".repeat(64) };
const query: HistoryQuery = {
  search: "%_,", searchField: "all", sort: { key: "created_at", dir: "desc" }, offset: 0, limit: 50,
  filters: { actor: [id], change: ["title"] },
};
const scope: HistoryScope = { entityFilter: "All", dateFrom: "", dateTo: "" };

it("sends literal criteria, omits unset dates and preserves hidden actor names", async () => {
  rpc.mockResolvedValueOnce({ data: page });
  expect(await fetchHistoryPage(query, scope)).toEqual(page);
  expect(rpc.mock.calls).toEqual([["history_table", { p_query: query, p_column: "", p_entity: "All" }]]);
});

it("uses identical calendar shortcuts on page and choice requests", async () => {
  const range = { entityFilter: "Class", dateFrom: "2028-02-29", dateTo: "2028-03-02" };
  const choices = { ...page, rows: [{ value: null, label: "system" }, { value: id, label: "Test" }], total: 2, scopeTotal: 2 };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  await fetchHistoryPage(query, range);
  expect(await fetchHistoryChoices(query, "actor", range)).toEqual(choices);
  expect(rpc.mock.calls).toEqual(["", "actor"].map(p_column => ["history_table", {
    p_query: query, p_column, p_entity: "Class", p_from: "2028-02-29", p_to: "2028-03-02",
  }]));
});

it("allows more changed fields than audit rows and a one-sided date", async () => {
  const data = { ...page, total: 2, rows: ["title", "active"].map(value => ({ value, label: value })) };
  rpc.mockResolvedValueOnce({ data });
  expect(await fetchHistoryChoices(query, "change", { ...scope, dateTo: "2028-02-29" })).toEqual(data);
  expect(rpc).toHaveBeenCalledWith("history_table", {
    p_query: query, p_column: "change", p_entity: "All", p_to: "2028-02-29",
  });
});

it.each([{ entityFilter: "other" }, { dateFrom: "2026-02-29" }, { dateTo: "2026-04-31" }])(
  "refuses invalid shortcuts %j", async invalid => {
    await expect(fetchHistoryPage(query, { ...scope, ...invalid })).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  }
);

it.each([{ id: "bad" }, { actor_name: 5 }, { actor_id: "bad" }, { entity_id: null }, { entity_type: null },
  { action: false }, { old_value: undefined }, { new_value: undefined }, { created_at: "2026-02-29T12:00:00Z" },
  { created_at: "2026-02-27T12:00:00" }, { created_at: "2026-02-27T24:00:00Z" },
])("rejects malformed history rows %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
  await expect(fetchHistoryPage(query, scope)).rejects.toThrow();
});

it.each([{ revision: "bad" }, { scopeTotal: 0 }, { total: 2 }, { offset: 50 },
  { rows: [row, row], total: 2, scopeTotal: 2 },
])("rejects invalid pages %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
  await expect(fetchHistoryPage(query, scope)).rejects.toThrow();
});

it.each<[HistoryColumn, unknown]>([["created_at", "2025-02-29"], ["actor", "name"], ["what", null], ["change", 5]])(
  "rejects malformed %s choices", async (column, value) => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ value, label: "Sample" }] } });
    await expect(fetchHistoryChoices(query, column, scope)).rejects.toThrow();
  }
);

it("rejects duplicate choice IDs", async () => {
  const choice = { value: id, label: "Test" };
  rpc.mockResolvedValueOnce({ data: { ...page, total: 2, scopeTotal: 2, rows: [choice, choice] } });
  await expect(fetchHistoryChoices(query, "actor", scope)).rejects.toThrow();
});

it("surfaces revoked access without returning stale data", async () => {
  rpc.mockResolvedValueOnce({ data: page, error: { code: "42501", message: " " } });
  await expect(fetchHistoryPage(query, scope)).rejects.toMatchObject({ code: "42501", message: "Could not load history." });
});
