import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  insertCoachRate, loadCoaches, loadPayouts, loadClassShadowCoaches, loadSessionCoachAbsences,
  loadSessionCoaches, loadLessonSessions,
} from "./wages.repo";
import { generateCoachPayouts, markPayoutPaid } from "./wages.rpc";

type Query = {
  table: string; fields?: string; exact?: boolean; order: string[]; filters: Record<string, unknown>;
  from: number; to: number;
};
type Response = { data: unknown[] | null; count: number | null; error?: { message: string } };
let read: (query: Query) => Response;
let queries: Query[];
let log: unknown[][];

function from(table: string) {
  log.push(["from", table]);
  const q: Query = { table, order: [], filters: {}, from: 0, to: 999 };
  queries.push(q);
  const chain = {
    select(fields: string, opts?: { count: string }) {
      q.fields = fields;
      q.exact = opts?.count === "exact";
      return chain;
    },
    eq(key: string, value: unknown) { q.filters[key] = value; return chain; },
    in(key: string, value: string[]) { q.filters[key] = value; return chain; },
    order(key: string) { q.order.push(key); return chain; },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    insert(value: unknown) { log.push(["insert", value]); return Promise.resolve({ error: null }); },
    then(resolve: (response: Response) => void) { resolve(read(q)); },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => from(table),
    rpc: async (...args: unknown[]) => { log.push(["rpc", ...args]); return { error: null }; },
  },
}));

const id = (n: number) => "169a0000-0000-0000-0000-" + String(n).padStart(12, "0");
const coach = { id: id(1), profiles: { full_name: "Sample" } };
const payout = { id: id(2), coach_id: coach.id, gross_amount: 1001, status: "paid" };
const rate = { id: id(3), coach_id: coach.id, amount: 1, unit_minutes: 30, effective_from: "2026-09-01", role: "shadow" };
const item = {
  id: id(4), payout_id: payout.id, lesson_session_id: id(5), class_title: "Lane", session_date: "2026-09-01",
  basis: "duration", minutes: 30, amount: 1, is_adjustment: false, original_period: null,
};
const sample: Record<string, unknown[]> = {
  coaches: [coach], coach_rates: [rate], coach_payouts: [payout], coach_payout_items: [item],
};
function source(tables: Record<string, unknown[]>) {
  return (q: Query) => {
    const rows = tables[q.table] ?? [];
    return { data: rows.slice(q.from, q.to + 1), count: rows.length };
  };
}

beforeEach(() => {
  log = [];
  queries = [];
  read = source(sample);
});

const coaches = () => loadCoaches("tenant-A");
const payouts = () => loadPayouts("tenant-A", "2026-09");

it("scopes pay to the tenant and month and reads every child past 1000", async () => {
  const items = Array.from({ length: 1001 }, (_, n) => ({ ...item, id: id(n + 20), lesson_session_id: id(n + 30) }));
  const rates = items.map(({ id }) => ({ ...rate, id }));
  read = source({ ...sample, coach_rates: rates, coach_payout_items: items });
  const [a, b] = await Promise.all([coaches(), payouts()]);
  expect(a.data?.[0].coach_rates).toEqual(rates.map(({ amount, unit_minutes, effective_from, role }) =>
    ({ amount, unit_minutes, effective_from, role })));
  expect(b.data?.[0].coach_payout_items).toEqual(items.map(({ payout_id: _, ...rest }) => rest));
  for (const q of queries) {
    expect(q.exact).toBe(true);
    expect(q.order).toEqual(["id"]);
    expect(q.to).toBe(q.from + 999);
    if (q.table === "coaches") expect(q.filters).toEqual({ tenant_id: "tenant-A" });
    if (q.table === "coach_payouts") expect(q.filters).toEqual({ tenant_id: "tenant-A", period_month: "2026-09" });
    if (q.table === "coach_rates") expect(q.filters).toEqual({ coach_id: [coach.id] });
    if (q.table === "coach_payout_items") expect(q.filters).toEqual({ payout_id: [payout.id] });
  }
  expect(queries.find(q => q.table === "coach_rates")?.fields).toContain("amount, unit_minutes, effective_from, role");
  expect(queries.find(q => q.table === "coach_payout_items")?.fields)
    .toContain("lesson_session_id, class_title, session_date, basis, minutes, amount, is_adjustment, original_period");
});

it("batches all 1001 parent IDs without leaking children between groups", async () => {
  const ids = Array.from({ length: 1001 }, (_, n) => id(n + 30));
  const top = source({
    coaches: ids.map(id => ({ ...coach, id })),
    coach_payouts: ids.map(id => ({ ...payout, id, coach_id: id })),
  });
  read = q => {
    const keys = (q.filters.coach_id ?? q.filters.payout_id) as string[] | undefined;
    if (!keys) return top(q);
    const data = keys.map(key => q.table === "coach_rates"
      ? { ...rate, id: key, coach_id: key, amount: ids.indexOf(key) }
      : { ...item, id: key, payout_id: key });
    return { data, count: data.length };
  };
  const [a, b] = await Promise.all([coaches(), payouts()]);
  expect(a.data?.map(c => c.coach_rates[0].amount)).toEqual(ids.map((_, i) => i));
  expect(b.data?.map(p => p.coach_payout_items[0].id)).toEqual(ids);
  for (const q of queries.filter(q => q.table === "coach_rates" || q.table === "coach_payout_items")) {
    expect(((q.filters.coach_id ?? q.filters.payout_id) as string[]).length).toBeLessThanOrEqual(100);
  }
});

it.each([
  ["coaches", coaches], ["coach_rates", coaches], ["coach_payouts", payouts], ["coach_payout_items", payouts],
  ["class_shadow_coaches", () => loadClassShadowCoaches("tenant-A", [id(2)])],
  ["session_coaches", () => loadSessionCoaches("tenant-A", [id(2)])],
  ["session_coach_absences", () => loadSessionCoachAbsences("tenant-A", [id(2)])],
  ["lesson_sessions", () => loadLessonSessions([id(2)])],
] as const)("rejects partial and failed %s reads", async (table, load) => {
  for (const failure of [{ data: [], count: 1 }, { data: null, count: null, error: { message: "Denied" } }]) {
    read = q => q.table === table ? failure : source(sample)(q);
    const result = await load();
    expect(result.error?.message).toBeTruthy();
    expect(result.data).toBeNull();
  }
});

it.each([
  ["coach_rates", { ...rate, coach_id: id(99) }, coaches],
  ["coach_rates", { ...rate, amount: null }, coaches],
  ["coach_rates", { ...rate, effective_from: "2026-02-29" }, coaches],
  ["coach_rates", { ...rate, role: "other" }, coaches],
  ["coach_payouts", { ...payout, status: "unknown" }, payouts],
  ["coach_payouts", { ...payout, gross_amount: null }, payouts],
  ["coach_payout_items", { ...item, amount: null }, payouts],
  ["coach_payout_items", { ...item, payout_id: id(99) }, payouts],
  ["coach_payout_items", { ...item, is_adjustment: null }, payouts],
] as const)("refuses malformed or out-of-scope %s data %j", async (table, row, load) => {
  read = source({ ...sample, [table]: [row] });
  const result = await load();
  expect(result.error?.message).toBeTruthy();
  expect(result.data).toBeNull();
});

it("keeps all payout sessions including prior-month adjustments and rejects missing lessons", async () => {
  const rows = [1, 2].map(n => ({ id: id(n), class_id: id(n + 10), session_date: n === 1 ? "2026-09-01" : "2026-08-01" }));
  read = source({ lesson_sessions: rows });
  const request = () => loadLessonSessions([id(1), id(2), id(1)]);
  expect((await request()).data).toEqual(rows);
  expect(queries[0].filters).toEqual({ id: [id(1), id(2)] });
  read = source({ lesson_sessions: [rows[0]] });
  expect((await request()).error?.message).toBeTruthy();
});

it.each([
  ["class_shadow_coaches", "class_id", loadClassShadowCoaches],
  ["session_coaches", "lesson_session_id", loadSessionCoaches],
  ["session_coach_absences", "lesson_session_id", loadSessionCoachAbsences],
] as const)("limits %s to bounded unique IDs and refuses unrelated rows", async (table, key, load) => {
  const ids = Array.from({ length: 201 }, (_, n) => id(n + 20));
  const row = (value: string) => ({
    [key]: value, coach_id: coach.id, id: value, effective_from: "2026-07-01", effective_to: null,
  });
  read = q => {
    const data = ((q.filters[key] as string[] | undefined) ?? []).map(row);
    return { data, count: data.length };
  };
  expect(await load("tenant-A", [])).toEqual({ data: [], error: null });
  expect(queries).toHaveLength(0);
  const result = await load("tenant-A", [...ids, ids[0]]);
  expect(result.data).toHaveLength(ids.length);
  expect(queries.flatMap(q => q.filters[key])).toEqual(ids);
  for (const q of queries) {
    expect(q.table).toBe(table);
    expect(q.filters.tenant_id).toBe("tenant-A");
    expect((q.filters[key] as string[]).length).toBeLessThanOrEqual(100);
    expect(q.order.length).toBeGreaterThan(0);
    expect(q.exact).toBe(true);
  }
  read = source({ [table]: [row(id(987))] });
  expect((await load("tenant-A", ids)).error?.message).toBeTruthy();
});

it("discards complete prior batches on a later lesson failure", async () => {
  const ids = Array.from({ length: 101 }, (_, n) => id(n + 10));
  read = q => {
    const batch = q.filters.id as string[];
    if (batch.includes(ids[100])) return { data: null, count: null, error: { message: "Denied" } };
    return { data: batch.map(id => ({ id, class_id: coach.id, session_date: "2026-07-01" })), count: batch.length };
  };
  expect(await loadLessonSessions(ids)).toEqual({ data: null, error: { message: "Denied" } });
  expect(queries).toHaveLength(2);
});

describe("wages RPCs", () => {
  it("generateCoachPayouts passes its args through untouched", async () => {
    await generateCoachPayouts({ p_tenant_id: "tenant-A", p_period_month: "2026-09" });
    expect(log).toEqual([
      ["rpc", "generate_coach_payouts", { p_tenant_id: "tenant-A", p_period_month: "2026-09" }],
    ]);
  });

  it("markPayoutPaid passes its args through untouched", async () => {
    await markPayoutPaid({ p_payout_id: "payout-1" });
    expect(log).toEqual([["rpc", "mark_payout_paid", { p_payout_id: "payout-1" }]]);
  });
});

describe("insertCoachRate — a new effective-dated row", () => {
  it("insertCoachRate inserts the row with its role and never updates or upserts", async () => {
    const row = { coach_id: "c1", amount: 30, unit_minutes: 45, effective_from: "2026-12-01", role: "shadow" as const };
    await insertCoachRate(row);
    expect(log).toEqual([
      ["from", "coach_rates"],
      ["insert", { coach_id: "c1", amount: 30, unit_minutes: 45, effective_from: "2026-12-01", role: "shadow" }],
    ]);
  });
});
