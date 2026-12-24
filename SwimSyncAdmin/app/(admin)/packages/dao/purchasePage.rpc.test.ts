import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { fetchPurchaseChoices, fetchPurchasePage, loadAllPending } from "./purchasePage.rpc";

let rpc: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: { get rpc() { return rpc; } } }));
beforeEach(() => { rpc = vi.fn(); });

const query = {
  search: "%_,", searchField: "all" as const, filters: { children: [null] },
  sort: { key: "parent_name" as const, dir: "asc" as const }, offset: 0, limit: 50,
};
const id = (n: number) => "a0000000-0000-4000-8000-" + String(n).padStart(12, "0");
const purchase = (n: number) => ({
  id: id(n), parent_id: id(2000 + n), product_id: id(4000), name: "Pack", category_name: null,
  parent_name: "Family", children: [], student_id: null, student_name: null,
  lesson_count: 10, rate_per_lesson: 10, total_value: 100, amount_payable: 90, discount_amount: 10,
  value_remaining: 100, lessons_remaining: 10, status: "pending", confirmed_at: null,
  requested_at: "2026-09-15T12:00:00+08:00", start_date: null, expires_on: null, no_expiry: false,
  holiday_extension_days: 0, cancel_extension_days: 0, manual_extension_days: 0,
  reference_number: "PKG-2026-" + String(n).padStart(4, "0"), offered_by: null,
  paid_claimed_at: null, not_received_at: null, superseded_by: null, carried_over_start: null, carried_over_lessons: null,
  refund: null,
});
const page = {
  offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64), rows: [purchase(1)],
  summary: { pending: 1, superseded: 2 },
};

it("scopes rows and choices to the same panel, superseded flag and literal filters", async () => {
  const choices = { ...page, rows: [{ value: null, label: "(Blanks)" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchPurchasePage(query, "pending", true)).toMatchObject(page);
  expect(await fetchPurchaseChoices(query, "children", "pending", true)).toMatchObject(choices);
  expect(rpc.mock.calls).toEqual(["", "children"].map(p_column => ["package_purchase_table", {
    p_query: query, p_panel: "pending", p_column, p_show_superseded: true,
  }]));
});

it("rejects refund details belonging to another purchase", async () => {
  const refund = { id: id(6), parent_package_id: id(2), amount: 25, refunded_on: "2026-09-16", note: null };
  const row = { ...purchase(1), status: "cancelled", confirmed_at: "2026-09-15T13:00:00+08:00",
    start_date: "2026-09-15", expires_on: "2026-12-08", refund };
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [row] } });
  await expect(fetchPurchasePage(query, "held")).rejects.toThrow();
  const valid = { ...row, refund: { ...refund, parent_package_id: row.id } };
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [valid] } });
  expect((await fetchPurchasePage(query, "held")).rows).toMatchObject([valid]);
});

const rows = Array.from({ length: 1001 }, (_, i) => purchase(i + 1));
const first = { ...page, total: 1001, scopeTotal: 1001, rows: rows.slice(0, 1000),
  summary: { pending: 1001, superseded: 2 } };
const last = { ...first, offset: 1000, rows: rows.slice(1000) };

it("loads every pending request for sales independently of panel filters", async () => {
  rpc.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce({ data: last });
  expect((await loadAllPending()).map(row => row.id)).toEqual(rows.map(row => row.id));
  expect(rpc.mock.calls.map(([, args]) => args.p_query.offset)).toEqual([0, 1000]);
  for (const [, args] of rpc.mock.calls) {
    expect(args).toMatchObject({ p_panel: "pending", p_show_superseded: false,
      p_query: { limit: 1000, filters: {}, search: "" } });
  }
});

it.each([{ error: { message: "revoked" } }, { data: { ...last, rows: [] } },
  { data: { ...last, revision: "b".repeat(64) } }])("rejects partial pending lists", async response => {
  rpc.mockResolvedValueOnce({ data: first }).mockResolvedValueOnce(response);
  await expect(loadAllPending()).rejects.toThrow();
});

const undated = { ...purchase(1), status: "active", confirmed_at: "2026-09-15T13:00:00+08:00",
  start_date: "2026-09-15", expires_on: null, no_expiry: true };

it("accepts an active package with no end date, and the filter choice for it", async () => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [undated] } });
  expect((await fetchPurchasePage(query, "held")).rows).toMatchObject([undated]);
  const choice = { value: "no_expiry", label: "No end date" };
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [choice] } });
  expect((await fetchPurchaseChoices(query, "expires_on", "held")).rows).toEqual([choice]);
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [choice] } });
  await expect(fetchPurchaseChoices(query, "start_date", "held")).rejects.toThrow();
});

it.each([{ no_expiry: false }, { no_expiry: undefined }, { expires_on: "2026-12-08" }])(
  "rejects an active package whose end date does not match its terms %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...undated, ...patch }] } });
    await expect(fetchPurchasePage(query, "held")).rejects.toThrow();
  });
