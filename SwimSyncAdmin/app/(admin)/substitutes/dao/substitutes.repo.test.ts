import { beforeEach, expect, it, vi } from "vitest";
import { loadMonthSessions, loadPickerData, loadSessionCoaches } from "./substitutes.repo";

const id = (n: number) => "16940000-0000-0000-0000-" + String(n).padStart(12, "0");
const tenant = id(1);
const session = { id: id(2), session_date: "2026-03-03" };
const roster = { id: id(3), lesson_session_id: session.id, coach_id: id(4) };
const coach = { id: id(4), profiles: { full_name: "Test coach" } };
const cls = { id: id(5), coach_id: coach.id, coaches: coach, title: "Lane", is_active: true, day_of_week: "tuesday", start_time: "09:00:00" };

type Result = { data: unknown[] | null; count: number | null; error?: { message: string } };
type Request = {
  table: string;
  order: string[];
  exact: boolean;
  filters: Record<string, unknown>;
  from?: number;
  to?: number;
};
let requests: Request[];
let read: (request: Request) => Result;
let business: string | null;

function from(table: string) {
  const request: Request = { table, order: [], exact: false, filters: {} };
  requests.push(request);
  const query = {
    select(_columns: string, options?: { count: string }) {
      request.exact = options?.count === "exact";
      return query;
    },
    order(key: string) { request.order.push(key); return query; },
    eq(key: string, value: unknown) { request.filters[key] = value; return query; },
    in(key: string, value: unknown) { request.filters[key] = value; return query; },
    gte(key: string, value: unknown) { request.filters[key + ".gte"] = value; return query; },
    lte(key: string, value: unknown) { request.filters[key + ".lte"] = value; return query; },
    range(start: number, end: number) { request.from = start; request.to = end; return query; },
    then(resolve: (result: Result) => void) { resolve(read(request)); },
  };
  return query;
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (table: string) => from(table),
    rpc: async (name: string) => ({ data: name === "current_tenant_id" ? business : null, error: null }),
  },
}));

beforeEach(() => {
  requests = [];
  business = tenant;
  read = () => ({ data: [], count: 0 });
});

it("loads and rechecks every class and coach past 1000 in stable tenant order", async () => {
  const classes = Array.from({ length: 1001 }, (_, n) => ({ ...cls, id: id(n + 20) }));
  const coaches = Array.from({ length: 1001 }, (_, n) => ({ ...coach, id: id(n + 4) }));
  read = ({ table, from = 0, to = 999 }) => ({
    data: (table === "classes" ? classes : coaches).slice(from, to + 1), count: 1001,
  });
  const result = await loadPickerData();
  expect(result.error).toBeNull();
  expect(result.classRows.map(row => row.id)).toEqual(classes.map(row => row.id));
  expect(result.coachRows.map(row => row.id)).toEqual(coaches.map(row => row.id));
  for (const table of ["classes", "coaches"]) {
    expect(requests.filter(r => r.table === table)).toEqual([0, 1000, 0, 1000].map(start => ({
      table, exact: true, filters: { tenant_id: tenant }, order: table === "classes" ? ["title", "id"] : ["id"],
      from: start, to: start + 999,
    })));
  }
});

it("never reads pickers without a business", async () => {
  business = null;
  expect(await loadPickerData()).toEqual({ classRows: [], coachRows: [], error: expect.any(String) });
  expect(requests).toEqual([]);
});

it.each([
  { data: [coach], count: 2 },
  { data: [coach, coach], count: 2 },
  { data: [coach], count: null },
  { data: [coach], count: 1, error: { message: "" } },
  { data: null, count: 0 },
])("discards both pickers when one is incomplete %j", async response => {
  read = ({ table }) => table === "classes" ? { data: [cls], count: 1 } : response;
  const result = await loadPickerData();
  expect(result.error).toBeTruthy();
  expect(result.classRows).toEqual([]);
  expect(result.coachRows).toEqual([]);
});

const month = () => loadMonthSessions(cls.id, "2026-03-01", "2026-03-31");
const assignments = () => loadSessionCoaches([session.id]);

it("loads complete month and assignment reads in scope", async () => {
  read = ({ table }) => ({ data: [table === "lesson_sessions" ? session : roster], count: 1 });
  expect(await month()).toEqual({ data: [session], error: null });
  expect(await assignments()).toEqual({ data: [roster], error: null });
  expect(requests).toMatchObject([
    { table: "lesson_sessions", exact: true, filters: { class_id: cls.id, "session_date.gte": "2026-03-01", "session_date.lte": "2026-03-31" } },
    { table: "session_coaches", exact: true, filters: { lesson_session_id: [session.id] } },
  ]);
});

it.each([
  [month, [session], 2],
  [month, [{ ...session, session_date: "2026-04-01" }], 1],
  [month, [session, { ...session, id: id(9) }], 2],
  [assignments, [roster], 2],
  [assignments, [{ ...roster, lesson_session_id: id(9) }], 1],
  [assignments, [roster, { ...roster, id: id(9) }], 2],
] as const)("rejects incomplete or ambiguous %s rows %j", async (load, rows, count) => {
  read = () => ({ data: [...rows], count });
  const result = await load();
  expect(result.error).toBeTruthy();
  expect(result.data).toBeNull();
});

it.each([{ coach_id: null }, { title: null }, { is_active: null }, { day_of_week: "unknown" }, { start_time: null }])(
  "rejects a partially populated class %j", async patch => {
    read = ({ table }) => ({ data: [table === "classes" ? { ...cls, ...patch } : coach], count: 1 });
    expect((await loadPickerData()).error).toBeTruthy();
  }
);

it("rejects a malformed assignment coach identifier", async () => {
  read = () => ({ data: [{ ...roster, coach_id: "bad" }], count: 1 });
  expect((await assignments()).error).toBeTruthy();
});
