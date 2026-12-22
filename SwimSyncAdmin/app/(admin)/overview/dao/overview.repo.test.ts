import { beforeEach, expect, it, vi } from "vitest";
import type { OverviewQuery } from "../types";
import { fetchOverviewChoices, fetchOverviewPage } from "./overview.repo";

const h = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => h.rpc(...args) } }));

const id = (n: number) => `17000000-0000-0000-0000-00000000000${n}`;
const child = { id: id(2), full_name: "Mia Tan", tag: "monthly", coverage: "package", lessons_left: 8,
  starts_on: null, mismatch: true };
const row = { id: id(1), parent_name: "Tan Wei Ling", email: null, owed: 284.5, overdue: 100, invoices: 2,
  credit: 12.5, charge: 8, lessons_left: 8, children: [child] };
const summary = { canSeePackages: true, owed: 284.5, overdue: 100, credit: 12.5, charge: 8, monthly: 1, package: 0,
  mismatch: 1, unlinked: 0 };
const page = { rows: [row], total: 1, scopeTotal: 4, offset: 0, revision: "a".repeat(64), summary };
const hiddenChild = { ...child, coverage: null, lessons_left: null, mismatch: null };
const hidden = { ...page, rows: [{ ...row, lessons_left: null, children: [hiddenChild] }],
  summary: { ...summary, canSeePackages: false, mismatch: null } };
const query: OverviewQuery = { search: "tan", searchField: "all", filters: {}, sort: { key: "owed", dir: "desc" },
  offset: 0, limit: 50 };

beforeEach(() => { h.rpc = vi.fn(); });

it("sends the search, the column and the filter button to the database", async () => {
  const choices = { ...page, rows: [{ value: "284.50", label: "S$284.50" }] };
  h.rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchOverviewPage(query, "mismatch")).toEqual(page);
  expect(await fetchOverviewChoices(query, "owed", "monthly")).toEqual(choices);
  expect(h.rpc.mock.calls).toEqual([
    ["overview_table", { p_query: query, p_column: "", p_show: "mismatch" }],
    ["overview_table", { p_query: query, p_column: "owed", p_show: "monthly" }],
  ]);
});

it("accepts a role without Packages, and a family with nothing owed and no children", async () => {
  const empty = { ...row, owed: 0, overdue: 0, invoices: 0, credit: 0, charge: 0, children: [] };
  h.rpc.mockResolvedValueOnce({ data: hidden }).mockResolvedValueOnce({ data: { ...page, rows: [empty] } });
  expect(await fetchOverviewPage(query, "all")).toEqual(hidden);
  expect((await fetchOverviewPage(query, "all")).rows).toEqual([empty]);
});

it("keeps the database's refusal code", async () => {
  h.rpc.mockResolvedValueOnce({ data: null, error: { message: "insufficient_privilege", code: "42501" } });
  await expect(fetchOverviewPage(query, "mismatch")).rejects.toMatchObject({ code: "42501" });
});

it.each([{ owed: null }, { owed: "284.50" }, { overdue: 300 }, { credit: -1 }, { id: "" }, { lessons_left: 1.5 },
  { children: null }, { children: [child, child] }, { children: [{ ...child, tag: "ad_hoc" }] },
  { children: [{ ...child, coverage: null }] }, { children: [{ ...child, mismatch: null }] },
  { children: [{ ...child, starts_on: "5 Jan" }] }])("rejects the malformed row %j", async patch => {
  h.rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
  await expect(fetchOverviewPage(query, "all")).rejects.toThrow("Incomplete");
});

it.each([undefined, { ...summary, owed: null }, { ...summary, overdue: undefined }, { ...summary, mismatch: null }])(
  "rejects the malformed summary %j", async bad => {
    h.rpc.mockResolvedValueOnce({ data: { ...page, summary: bad } });
    await expect(fetchOverviewPage(query, "all")).rejects.toThrow("Incomplete");
  });

it.each([
  ["family lessons", { rows: [{ ...hidden.rows[0], lessons_left: 8 }] }],
  ["a child's label", { rows: [{ ...hidden.rows[0], children: [{ ...hiddenChild, coverage: "package" }] }] }],
  ["a child's lessons", { rows: [{ ...hidden.rows[0], children: [{ ...hiddenChild, lessons_left: 8 }] }] }],
  ["a start date", { rows: [{ ...hidden.rows[0], children: [{ ...hiddenChild, starts_on: "2027-01-05" }] }] }],
  ["a mismatch", { rows: [{ ...hidden.rows[0], children: [{ ...hiddenChild, mismatch: false }] }] }],
  ["the mismatch count", { summary: { ...hidden.summary, mismatch: 1 } }],
])("rejects %s sent to a role without Packages", async (_what, patch) => {
  h.rpc.mockResolvedValueOnce({ data: { ...hidden, ...patch } });
  await expect(fetchOverviewPage(query, "all")).rejects.toThrow("Incomplete");
});

it("rejects a child who does not belong under the filter button", async () => {
  h.rpc.mockResolvedValue({ data: page });
  await expect(fetchOverviewPage(query, "package")).rejects.toThrow("Incomplete");
  await expect(fetchOverviewPage(query, "monthly")).resolves.toEqual(page);
});

it.each([["owed", null], ["credit", "free"], ["parent_name", "Tan"], ["lessons_left", "-1"], ["children", "Mia"]] as const)(
  "rejects a %s choice of %j", async (column, value) => {
    h.rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ value, label: "x" }] } });
    await expect(fetchOverviewChoices(query, column, "all")).rejects.toThrow("Incomplete");
  });
