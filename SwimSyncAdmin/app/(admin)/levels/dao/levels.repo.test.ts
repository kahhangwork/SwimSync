import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { fetchLevelChoices, fetchLevelPage, saveSkillOrder } from "./levels.repo";

let rpc: Mock;
let table: { id: string; label: string; sort_order: number }[];
let writes: Record<string, unknown>[];
let failOn: number;
let readFails: boolean;
let betweenReadAndWrite: () => void;
vi.mock("@/lib/supabase", () => ({ supabase: {
  rpc: (...args: unknown[]) => rpc(...args),
  from: () => ({
    select: () => ({
      in: async (_column: string, ids: string[]) => {
        if (readFails) return { data: null, error: { message: "offline" } };
        const data = table.filter(r => ids.includes(r.id)).map(r => ({ id: r.id, sort_order: r.sort_order }));
        betweenReadAndWrite();
        return { data, error: null };
      },
    }),
    update: (patch: Record<string, unknown>) => {
      const match: [string, unknown][] = [];
      const request = {
        eq: (column: string, value: unknown) => { match.push([column, value]); return request; },
        select: async () => {
          writes.push(patch);
          if (writes.length === failOn) return { data: null, error: { message: "offline" } };
          const hit = table.filter(r => match.every(([column, value]) => r[column as keyof typeof r] === value));
          for (const r of hit) Object.assign(r, patch);
          return { data: hit.map(r => ({ id: r.id })), error: null };
        },
      };
      return request;
    },
  }),
} }));

beforeEach(() => {
  rpc = vi.fn();
  table = [];
  writes = [];
  failOn = 0;
  readFails = false;
  betweenReadAndWrite = () => {};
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

describe("saving the order of a level's skills", () => {
  const kick = { id: "kick", label: "Kick", sort_order: 1 };
  const float = { id: "float", label: "Float", sort_order: 2 };
  const glide = { id: "glide", label: "Glide", sort_order: 3 };
  const inOrder = () => [...table].sort((x, y) => x.sort_order - y.sort_order).map(r => r.label);
  const now = (skill: typeof kick) => ({ ...table.find(r => r.id === skill.id)! });

  beforeEach(() => {
    table = [kick, float, glide].map(r => ({ ...r }));
  });

  it("writes only the positions that changed, so another admin's new name stays", async () => {
    table[1].label = "Back float";
    expect((await saveSkillOrder([float, kick, glide])).error).toBeNull();
    expect(inOrder()).toEqual(["Back float", "Kick", "Glide"]);
    expect(writes).toEqual([{ sort_order: 1 }, { sort_order: 2 }]);
  });

  it.each([1, 2])("stops and says so when save %i fails, and the next try puts it right", async nth => {
    failOn = nth;
    expect((await saveSkillOrder([float, kick, glide])).error).toBeTruthy();
    expect(writes).toHaveLength(nth);
    failOn = 0;
    expect((await saveSkillOrder([now(float), now(kick), now(glide)])).error).toBeNull();
    expect(inOrder()).toEqual(["Float", "Kick", "Glide"]);
  });

  const removed = () => { table = table.filter(r => r.id !== "kick"); };
  const movedElsewhere = () => { table.find(r => r.id === "float")!.sort_order = 9; };

  it.each([["removed", removed], ["moved", movedElsewhere], ["not readable", () => { readFails = true; }]])(
    "changes nothing and says so when a skill was %s since the page loaded", async (_what, change) => {
      change();
      const before = table.map(r => ({ ...r }));
      expect((await saveSkillOrder([float, kick, glide])).error).toBeTruthy();
      expect(writes).toEqual([]);
      expect(table).toEqual(before);
    });

  it("notices a removed skill whose own position would not change", async () => {
    table = [{ ...float, sort_order: 3 }];
    expect((await saveSkillOrder([{ ...float, sort_order: 3 }, { ...kick, sort_order: 2 }])).error).toBeTruthy();
    expect(writes).toEqual([]);
  });

  it.each([["removed", removed], ["moved", movedElsewhere]])(
    "still says so, and leaves it alone, when a skill is %s just before the write", async (_what, change) => {
      betweenReadAndWrite = change;
      expect((await saveSkillOrder([float, kick, glide])).error).toBeTruthy();
      expect(table.find(r => r.id === "kick")?.sort_order).toBe(change === removed ? undefined : 1);
      expect(now(float).sort_order).toBe(change === removed ? 1 : 9);
    });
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
