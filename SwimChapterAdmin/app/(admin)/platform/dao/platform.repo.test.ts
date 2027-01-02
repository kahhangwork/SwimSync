import { describe, it, expect, vi, beforeEach } from "vitest";

import { loadOverview, studentPackageCoverage, tenantAdmins } from "./platform.rpc";

type Request = {
  table: string; order: [string, boolean][]; filters: Record<string, unknown>;
  exact: boolean; from: number; to: number; args?: unknown;
};
type Result = { data: unknown[] | null; count: number | null; error?: { message: string } };
let log: unknown[][];
let requests: Request[];
let read: (q: Request) => Result;

function query(table: string, args?: unknown, options?: { count?: string }) {
  const q: Request = { table, args, exact: options?.count === "exact", order: [], filters: {}, from: 0, to: 999 };
  requests.push(q);
  const chain = {
    select(fields: string, opts?: { count?: string }) {
      log.push(["select", fields]);
      q.exact = opts?.count === "exact";
      return chain;
    },
    eq(key: string, value: unknown) { log.push(["eq", key, value]); q.filters[key] = value; return chain; },
    neq(key: string, value: unknown) { log.push(["neq", key, value]); return chain; },
    in(key: string, value: unknown) { log.push(["in", key, value]); q.filters[key] = value; return chain; },
    or(...values: unknown[]) { log.push(["or", ...values]); return chain; },
    ilike(...values: unknown[]) { log.push(["ilike", ...values]); return chain; },
    order(key: string, opts?: { ascending?: boolean }) { q.order.push([key, opts?.ascending ?? true]); return chain; },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    limit(n: number) { q.to = n - 1; return chain; },
    then(resolve: (v: Result) => void) { resolve(read(q)); },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: (name: string) => query(name),
    rpc: (name: string, args: unknown, opts?: { count?: string }) => query(name, args, opts),
  },
}));

beforeEach(() => {
  log = [];
  requests = [];
  read = () => ({ data: [], count: 0 });
});

import {
  activeClassesForStudent,
  childrenOfParents,
  familyCreditAt,
  parentLinksForStudent,
  searchStudents,
  parentsWithAnotherChildAt,
  searchFamilyMemberships,
} from "./platform.repo";

const NO_SUCH_PARENT = "00000000-0000-0000-0000-000000000000";

describe("platform.repo query shapes", () => {

  it("childrenOfParents with no matched parents sends the impossible-uuid sentinel, never an empty .in()", async () => {
    await childrenOfParents([]);
    const ins = log.filter((c) => c[0] === "in");
    expect(ins).toEqual([["in", "parent_id", [NO_SUCH_PARENT]]]);
  });

  it("childrenOfParents with matched parents filters on exactly those ids", async () => {
    await childrenOfParents(["p1", "p2"]);
    expect(log.filter((c) => c[0] === "in")).toEqual([["in", "parent_id", ["p1", "p2"]]]);
  });

  it("activeClassesForStudent reads only the child's ACTIVE enrolments, with the class title", async () => {
    await activeClassesForStudent("s1");
    expect(log.filter((c) => c[0] === "eq")).toEqual([
      ["eq", "student_id", "s1"],
      ["eq", "is_active", true],
    ]);
    expect(log.find((c) => c[0] === "select")![1]).toBe("id, classes(title)");
  });

  it("parentsWithAnotherChildAt counts only ACTIVE children at that business, never the one moving", async () => {
    await parentsWithAnotherChildAt("old", ["p1", "p2"], "s1");
    expect(log.find((c) => c[0] === "select")![1]).toMatch(/\bstudents!inner\(/);
    expect(log.filter((c) => ["in", "neq", "eq"].includes(c[0] as string))).toEqual([
      ["in", "parent_id", ["p1", "p2"]],
      ["neq", "student_id", "s1"],
      ["eq", "students.tenant_id", "old"],
      ["eq", "students.is_active", true],
    ]);
  });

  it("searchStudents looks for a star as a star", async () => {
    await searchStudents("Star*fish");
    expect(log.filter((c) => ["ilike", "or"].includes(c[0] as string))).toEqual([["or", 'full_name.imatch."Star\\\\*fish"']]);
  });

  it("searchFamilyMemberships inner-joins BOTH parents and profiles so the name-or-email filter restricts the memberships", async () => {
    await searchFamilyMemberships("smith");
    const select = log.find((c) => c[0] === "select")![1] as string;
    expect(select).toMatch(/\bparents!inner\(/);
    expect(select).toMatch(/\bprofiles!inner\(/);
    const or = log.find((c) => c[0] === "or")!;
    expect(or[2]).toEqual({ referencedTable: "parents.profiles" });
    expect(String(or[1])).toContain("smith");
  });
});

const id = (n: number) => "169c0000-0000-0000-0000-" + String(n).padStart(12, "0");
const ids = Array.from({ length: 1001 }, (_, n) => id(n + 20));

it("returns all 1001 matching students, memberships, children and move warnings in stable order", async () => {
  const parent = id(1);
  const rows = ids.map(key => ({
    id: key, parent_id: parent, student_id: key, tenant_id: key, is_active: true,
    assignment_status: "assigned", full_name: "Test", tenants: null, classes: { title: "Test" },
    parents: { profile_id: id(2), profiles: { full_name: "Test", email: "test" } },
    students: { id: key, tenant_id: key, is_active: true, full_name: "Test" },
  }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  const [students, families, children, classes, staying] = await Promise.all([
    searchStudents("50%_"), searchFamilyMemberships("50%_"), childrenOfParents([parent]),
    activeClassesForStudent(id(7)), parentsWithAnotherChildAt(id(9), [parent], id(7)),
  ]);
  expect(students.data?.map(r => r.id)).toEqual(ids);
  expect(families.data?.map(r => r.tenant_id)).toEqual(ids);
  expect(children.data?.map(r => r.students?.tenant_id)).toEqual(ids);
  expect(children.data?.[0]).not.toHaveProperty("student_id");
  expect(classes.data?.map(r => r.id)).toEqual(ids);
  expect(staying.data?.map(r => r.students?.id)).toEqual(ids);
  expect(log).toContainEqual(["or", 'full_name.ilike."*50\\\\%\\\\_*"']);
  expect(requests.every(q => q.exact && q.order.length > 0)).toBe(true);
  expect(requests.filter(q => q.from === 1000)).toHaveLength(10);
});

it("bounds family credit lookups to matched parents in one business", async () => {
  read = q => {
    const keys = q.filters.parent_id as string[];
    const data = keys.map(parent_id => ({ parent_id, credit_balance: 2 }));
    return { data, count: data.length };
  };
  const result = await familyCreditAt(id(1), [...ids, ids[0]]);
  expect(result.data?.map(r => r.parent_id)).toEqual(ids);
  for (const q of requests) {
    expect(q.filters.tenant_id).toBe(id(1));
    expect((q.filters.parent_id as string[]).length).toBeLessThanOrEqual(100);
  }
});

it.each([
  () => activeClassesForStudent(id(2)),
  () => childrenOfParents([id(2)]),
  () => parentLinksForStudent(id(2)),
  () => parentsWithAnotherChildAt(id(1), [id(2)], id(3)),
  () => familyCreditAt(id(1), [id(2)]),
  () => searchStudents("sample"),
  () => searchFamilyMemberships("sample"),
])("rejects short or failed pages for %s", async load => {
  for (const failure of [{ data: [], count: 1 }, { data: [], count: 0, error: { message: "" } }]) {
    read = () => failure;
    const result = await load();
    expect(result.error?.message).toBeTruthy();
    expect(result.data).toBeNull();
  }
});

it("rejects malformed or unrelated balances instead of displaying zero", async () => {
  for (const row of [{ parent_id: id(1), credit_balance: null }, { parent_id: id(2), credit_balance: 5 }]) {
    read = () => ({ data: [row], count: 1 });
    expect((await familyCreditAt(id(3), [id(1)])).error?.message).toBeTruthy();
  }
});

it("loads both overview sets and owner choices past 1000 with exact counts and unique ties", async () => {
  const rows = ids.map(key => ({ tenant_id: key, parent_id: key, profile_id: key, display_name: "Desk",
    joined_at: "2026-12-01T12:00:00Z", full_name: "Test", email: "sample", is_disabled: false, is_owner: false }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  const [overview, stranded] = await loadOverview();
  const admins = await tenantAdmins(id(1));
  expect(overview.data?.map(row => row.tenant_id)).toEqual(ids);
  expect(stranded.data?.map(row => row.parent_id)).toEqual(ids);
  expect(admins.data?.map(row => row.profile_id)).toEqual(ids);
  for (const q of requests) {
    expect(q.exact).toBe(true);
    if (q.table === "platform_tenant_overview") expect(q.order).toEqual([["display_name", true], ["tenant_id", true]]);
    if (q.table === "platform_stranded_parents") expect(q.order).toEqual([["joined_at", false], ["parent_id", true]]);
    if (q.table === "platform_tenant_admins") {
      expect(q.args).toEqual({ p_tenant_id: id(1) });
      expect(q.order).toEqual([["full_name", true], ["profile_id", true]]);
    }
  }
});

it("keeps coverage per student, parent and tenant while limiting RPC reads to matching IDs", async () => {
  const rows = ids.map(parent_id => ({ parent_id, student_id: id(2), tenant_id: id(1), coverage: "ad_hoc" }));
  read = q => ({ data: rows.slice(q.from, q.to + 1), count: rows.length });
  const result = await studentPackageCoverage([id(2)]);
  expect(result.data?.map(r => r.parent_id)).toEqual(ids);
  expect(requests[0].filters).toEqual({ student_id: [id(2)] });
  expect(requests[0].order.map(([key]) => key)).toEqual(["student_id", "parent_id", "tenant_id"]);
  read = () => ({ data: [rows[0], rows[0]], count: 2 });
  expect((await studentPackageCoverage([id(2)])).error?.message).toBeTruthy();
});

it("refuses failed coverage batches without returning partial results", async () => {
  read = q => (q.filters.student_id as string[] | undefined)?.includes(ids[1000])
    ? { data: null, count: null, error: { message: "Denied" } } : { data: [], count: 0 };
  expect(await studentPackageCoverage(ids)).toEqual({ data: null, error: { message: "Denied" } });
  expect(requests.every(q => (q.filters.student_id as string[]).length <= 100)).toBe(true);
});
