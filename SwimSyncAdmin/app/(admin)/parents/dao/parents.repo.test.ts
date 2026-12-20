import { expect, it, vi } from "vitest";
import { fetchFamilyPage, fetchFamilyChoices } from "./parents.repo";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { rpc } }));

const id = "16800000-0000-0000-0000-000000000001";
const row = { id, parent_id: id, tenant_id: "16800000-0000-0000-0000-000000000002",
  full_name: "Twin", email: "—", phone: null, children: [], is_active: true, inactivated_at: null,
  lessons_remaining: null };
const query = { search: "%_,", searchField: "all" as const, sort: { key: "full_name" as const, dir: "asc" as const },
  offset: 0, limit: 50, filters: { full_name: [id] } };
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 9, revision: "a".repeat(64),
  summary: { canSeePayment: false } };

it("scopes family pages and choices to the same literal name or email query", async () => {
  const choices = { ...page, rows: [{ value: id, label: "Twin" }] };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  expect(await fetchFamilyPage(query, false)).toMatchObject(page);
  expect(await fetchFamilyChoices(query, "full_name", false)).toMatchObject(choices);
  expect(rpc.mock.calls).toEqual(["", "full_name"].map(p_column => ["parent_table", {
    p_query: query, p_column, p_show_inactive: false,
  }]));
});

it.each([{ children: null }, { lessons_remaining: 0 }, { id: "" }, { children: [{ id }] }])(
  "rejects malformed rows or hidden balances %j", async patch => {
    rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
    await expect(fetchFamilyPage(query, true)).rejects.toThrow();
  });
