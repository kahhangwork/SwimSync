import { beforeEach, expect, it, vi } from "vitest";
import { ADMIN_AREAS } from "@/lib/permissions";
import { loadRoleData } from "./roles.repo";

type Row = Record<string, unknown>;
type Query = { table: string; order: string[]; exact: boolean; filters: unknown[][]; from: number; to: number };
let tables: Record<string, Row[]>;
let queries: Query[];
let failed: string | undefined;
let short: string | undefined;

function from(table: string) {
  const q: Query = { table, order: [], exact: false, filters: [], from: 0, to: 999 };
  queries.push(q);
  const chain = {
    select(_fields: string, options?: { count: string }) { q.exact = options?.count === "exact"; return chain; },
    order(key: string) { q.order.push(key); return chain; },
    eq(...args: unknown[]) { q.filters.push(["eq", ...args]); return chain; },
    not(...args: unknown[]) { q.filters.push(["not", ...args]); return chain; },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    then(resolve: (result: unknown) => void) {
      const data = tables[table].slice(q.from, q.to + 1);
      resolve({
        data: table === short ? data.slice(1) : data,
        count: q.exact ? tables[table].length : null,
        error: table === failed ? { message: "Read failed" } : null,
      });
    },
  };
  return chain;
}

vi.mock("@/lib/supabase", () => ({ supabase: { from: (table: string) => from(table) } }));

const id = (n: number) => "16990000-0000-0000-0000-" + String(n).padStart(12, "0");
function fixture(size: number) {
  const roles = Array.from({ length: size }, (_, n) => ({ id: id(n), name: "Desk", standard_key: null }));
  return {
    tenant_roles: roles,
    tenant_role_permissions: roles.flatMap(r => ADMIN_AREAS.map(area => ({ role_id: r.id, area, level: "view" }))),
    profiles: roles.map((r, n) => ({ id: id(2000 + n), admin_role_id: r.id })),
  };
}

beforeEach(() => {
  queries = [];
  failed = undefined;
  short = undefined;
  tables = fixture(1);
});

it("loads 1001 roles, 8008 cells and 1001 holders using stable ordered caller reads", async () => {
  const rows = fixture(1001);
  tables = rows;
  const result = await loadRoleData(id(7000));
  expect(result.roles).toEqual(rows.tenant_roles);
  expect(result.permissions).toEqual(rows.tenant_role_permissions);
  expect(result.holders).toEqual(rows.profiles.map(({ admin_role_id }) => ({ admin_role_id })));
  for (const q of queries) {
    expect(q.exact).toBe(true);
    expect(q.to).toBe(q.from + 999);
    if (q.table === "profiles" || q.table === "tenant_roles") expect(q.filters).toContainEqual(["eq", "tenant_id", id(7000)]);
    if (q.table === "tenant_roles") expect(q.order).toEqual(["name", "id"]);
    if (q.table === "tenant_role_permissions") expect(q.order).toEqual(["role_id", "area"]);
    if (q.table === "profiles") {
      expect(q.order).toEqual(["id"]);
      expect(q.filters).toEqual([["eq", "tenant_id", id(7000)], ["eq", "role", "tenant_admin"], ["not", "admin_role_id", "is", null]]);
    }
  }
  expect(queries.filter(q => q.from === 1000)).toHaveLength(6);
});

it("returns an empty result only when every source is empty", async () => {
  tables = fixture(0);
  expect(await loadRoleData(id(7000))).toEqual({ roles: [], permissions: [], holders: [] });
});

it.each(["tenant_roles", "tenant_role_permissions", "profiles"])("rejects failed and partial %s reads", async table => {
  failed = table;
  await expect(loadRoleData(id(7000))).rejects.toThrow("Read failed");
  failed = undefined;
  short = table;
  await expect(loadRoleData(id(7000))).rejects.toThrow();
});

it.each([
  ["tenant_roles", { id: "bad" }],
  ["tenant_roles", { name: null }],
  ["tenant_roles", { standard_key: false }],
  ["tenant_role_permissions", { role_id: id(55) }],
  ["tenant_role_permissions", { level: "unknown" }],
  ["tenant_role_permissions", { area: "unknown" }],
  ["tenant_role_permissions", { area: "profile" }],
  ["profiles", { id: "bad" }],
  ["profiles", { admin_role_id: id(55) }],
  ["profiles", { admin_role_id: null }],
] as const)("rejects malformed %s row %j", async (table, patch) => {
  Object.assign(tables[table][0], patch);
  await expect(loadRoleData(id(7000))).rejects.toThrow();
});

it("rejects a missing grid cell even when the count agrees with the incomplete source", async () => {
  tables.tenant_role_permissions.pop();
  await expect(loadRoleData(id(7000))).rejects.toThrow();
});

it("counts several distinct profiles assigned to the same role", async () => {
  tables.profiles.push({ id: id(4000), admin_role_id: id(0) });
  expect((await loadRoleData(id(7000))).holders).toEqual([{ admin_role_id: id(0) }, { admin_role_id: id(0) }]);
});
