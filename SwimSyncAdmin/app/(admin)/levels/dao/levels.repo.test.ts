import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { fetchLevelChoices, fetchLevelPage } from "./levels.repo";

let rpc: Mock;
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => rpc(...args) } }));

beforeEach(() => {
  rpc = vi.fn();
});

const id = "16800000-0000-0000-0000-000000000001";
const skills = [
  { id: "16800000-0000-0000-0000-000000000002", label: "Kick 10", sort_order: 1 },
  { id: "16800000-0000-0000-0000-000000000003", label: "Kick 2", sort_order: 1 },
];
const row = { id, label: "Dolphin", sort_order: 2, note: null, student_count: 0, inactive_count: 3, skills };
const page = { rows: [row], offset: 0, total: 1, scopeTotal: 1, revision: "a".repeat(64), summary: { nextOrder: 3 } };
const query = { search: "%_,", searchField: "all" as const, sort: { key: "skills" as const, dir: "desc" as const },
  offset: 0, limit: 50, filters: { label: [id], note: [null] } };

it("keeps former-only levels and server skill order and sends literal criteria for both reads", async () => {
  const choices = { ...page, total: 2, rows: skills.map(({ id: value, label }) => ({ value, label })) };
  rpc.mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: choices });
  const result = await fetchLevelPage(query);
  expect(result).toMatchObject(page);
  expect(result.rows[0].skills.map(s => s.label)).toEqual(["Kick 10", "Kick 2"]);
  expect(await fetchLevelChoices(query, "skills")).toMatchObject({ rows: choices.rows, total: 2 });
  expect(rpc.mock.calls).toEqual(["", "skills"].map(p_column => ["level_table", { p_query: query, p_column }]));
});

it("keeps active and former counts separate even with no skills", async () => {
  const mixed = { ...row, student_count: 2, skills: [] };
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [mixed] } });
  expect((await fetchLevelPage(query)).rows).toEqual([mixed]);
});

it.each([{ id: "invalid" }, { label: null }, { note: 1 }, { sort_order: 1.5 },
  { student_count: -1 }, { inactive_count: 0.5 }, { skills: null },
  { skills: [{ ...skills[0], id: "" }] }, { skills: [{ ...skills[0], sort_order: "1" }] },
  { skills: [skills[0], skills[0]] }])("rejects malformed level data %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, rows: [{ ...row, ...patch }] } });
  await expect(fetchLevelPage(query)).rejects.toThrow();
});

it.each([{ summary: null }, { summary: {} }, { summary: { nextOrder: 2.5 } }, { scopeTotal: 0 },
  { rows: [row, { ...row, skills: [] }], total: 2, scopeTotal: 2 }])("rejects invalid pages %j", async patch => {
  rpc.mockResolvedValueOnce({ data: { ...page, ...patch } });
  await expect(fetchLevelPage(query)).rejects.toThrow();
});

it("rejects RPC errors even with data", async () => {
  rpc.mockResolvedValueOnce({ data: page, error: { message: "offline" } })
    .mockResolvedValueOnce({ data: { ...page, rows: [{ value: id, label: row.label }] }, error: { message: "offline" } });
  await expect(fetchLevelPage(query)).rejects.toThrow();
  await expect(fetchLevelChoices(query, "label")).rejects.toThrow();
});

it("supplies a nonempty message for an RPC failure without details", async () => {
  rpc.mockResolvedValueOnce({ data: null, error: { message: "" } });
  await expect(fetchLevelPage(query)).rejects.toThrow(/\S/);
});
