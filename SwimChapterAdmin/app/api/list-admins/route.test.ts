import type { NextRequest } from "next/server";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { ADMIN_AREAS } from "@/lib/permissions";
import { GET } from "./route";

type Row = Record<string, unknown>;
type Query = {
  table: string; caller: boolean; exact: boolean; order: string[]; filters: Row; from: number; to: number;
};
let calls: Query[];
let tables: Record<string, Row[]>;
let auth: Mock;
let gate: Mock;
let failed: string | undefined;
let active: number;
let peak: number;

const id = (n: number) => "16980000-0000-0000-0000-" + String(n).padStart(12, "0");
const tenant = id(1);
const owner = id(2);
const role = id(3);
const stamp = "2026-12-01T08:00:00+08:00";
const req = { url: "https://example.test/api/list-admins?tenant_id=other" } as NextRequest;

function profile(profileId: string) {
  return {
    tenant_id: tenant, role: "tenant_admin", id: profileId, full_name: "Sample", email: "sample", phone: null,
    admin_disabled_at: null, created_at: stamp, admin_role_id: profileId === owner ? null : role,
  };
}

function from(table: string, caller: boolean) {
  const q: Query = { table, caller, exact: false, order: [], filters: {}, from: 0, to: 999 };
  calls.push(q);
  const chain = {
    select(_columns: string, options?: { count: string }) { q.exact = options?.count === "exact"; return chain; },
    order(key: string) { q.order.push(key); return chain; },
    eq(key: string, value: string) { q.filters[key] = value; return chain; },
    in(key: string, value: string[]) { q.filters[key] = value; return chain; },
    async single() {
      const data = tables[table].find(row => row.id === q.filters.id);
      return { data, error: table === failed ? { message: "internal diagnostic" } : null };
    },
    range(start: number, end: number) { q.from = start; q.to = end; return chain; },
    then(resolve: (v: unknown) => void) {
      const rows = tables[table].filter(row => Object.entries(q.filters).every(([key, value]) =>
        Array.isArray(value) ? value.includes(row[key]) : row[key] === value));
      resolve({
        data: rows.slice(q.from, q.to + 1), count: q.exact ? rows.length : null,
        error: table === failed ? { message: "internal diagnostic" } : null,
      });
    },
  };
  return chain;
}

function allowed() {
  return {
    ok: true, callerId: owner, tenantId: tenant, ownerProfileId: owner, isOwner: true,
    adminClient: { from: (table: string) => from(table, false), auth: { admin: { getUserById: auth } } },
    callerClient: { from: (table: string) => from(table, true) },
  };
}

vi.mock("@/lib/adminManagementGate", () => ({ requireArea: (...args: unknown[]) => gate(...args) }));

beforeEach(() => {
  failed = undefined;
  calls = [];
  peak = active = 0;
  tables = {
    profiles: [profile(owner), profile(id(4)), { ...profile(id(5)), admin_disabled_at: stamp }],
    coaches: [{ tenant_id: tenant, profile_id: id(4) }, { tenant_id: id(9), profile_id: owner }],
    tenant_roles: [{ id: role, tenant_id: tenant, name: "Desk", standard_key: "front_desk" }],
    tenant_role_permissions: ADMIN_AREAS.map(area => ({ role_id: role, area, level: "view" })),
  };
  auth = vi.fn(async (userId: string) => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--;
    return { data: { user: { id: userId, last_sign_in_at: userId === owner ? stamp : null, extra: "internal diagnostic" } } };
  });
  gate = vi.fn(allowed);
});

it("requires Admins View before any reads", async () => {
  gate.mockResolvedValueOnce({ ok: false, response: new Response(null, { status: 403 }) });
  expect((await GET(req)).status).toBe(403);
  expect(gate).toHaveBeenCalledWith(req, "admins", "view");
  expect(calls).toEqual([]);
  expect(auth).not.toHaveBeenCalled();
});

it("returns only scoped admins, coach flags and the caller-visible role grid", async () => {
  tables.profiles.push({ ...profile(id(11)), tenant_id: id(9) }, { ...profile(id(12)), role: "parent" });
  const response = await GET(req);
  expect(response.status).toBe(200);
  const base = { fullName: "Sample", email: "sample", phone: null, isCoach: false, isOwner: false, roleId: role };
  expect(await response.json()).toEqual({
    admins: [
      { ...base, id: owner, isOwner: true, roleId: null, status: "active" },
      { ...base, id: id(4), isCoach: true, status: "invited" },
      { ...base, id: id(5), status: "deactivated" },
    ],
    callerIsOwner: true,
    roles: [{ id: role, name: "Desk", standard_key: "front_desk" }],
    permissions: tables.tenant_role_permissions,
  });
  expect(auth.mock.calls).toEqual([[owner], [id(4)]]);
  expect(calls.filter(q => q.caller).map(q => q.table)).toEqual(["tenant_roles", "tenant_role_permissions"]);
  expect(calls.every(q => q.exact && q.order.length > 0)).toBe(true);
});

it("pages 1001 admins and bounds both coach batches and concurrent Auth calls", async () => {
  const ids = [owner, ...Array.from({ length: 1000 }, (_, n) => id(n + 20))];
  tables.profiles = ids.map(profile);
  tables.coaches = ids.map(profile_id => ({ tenant_id: tenant, profile_id }));
  const response = await GET(req);
  expect(response.status).toBe(200);
  const { admins } = await response.json();
  expect(admins.map((row: Row) => row.id)).toEqual(ids);
  expect(admins.every((row: Row) => row.isCoach)).toBe(true);
  expect(calls.filter(q => q.table === "profiles").every(q => q.order.join() === "created_at,id")).toBe(true);
  expect(calls.filter(q => q.table === "coaches").every(q => (q.filters.profile_id as string[]).length <= 100)).toBe(true);
  expect(peak).toBeLessThanOrEqual(10);
});

async function failsClosed() {
  const response = await GET(req);
  expect(response.ok).toBe(false);
  const body = await response.json();
  expect(body.admins).toBeUndefined();
  expect(JSON.stringify(body)).not.toContain("internal diagnostic");
}

it.each(["profiles", "coaches", "tenant_roles", "tenant_role_permissions"])("blocks failed %s reads", async table => {
  failed = table;
  await failsClosed();
});

it("blocks a role with an incomplete permission grid", async () => {
  tables.tenant_role_permissions.pop();
  await failsClosed();
});

it.each([{ data: { user: null } }, { data: { user: { id: id(90) } } }, { error: { message: "internal diagnostic" } }])(
  "rejects failed or mismatched Auth responses %j", async response => {
    auth.mockResolvedValueOnce(response);
    await failsClosed();
  }
);

it("discards results after access is revoked", async () => {
  gate.mockResolvedValueOnce(allowed()).mockResolvedValueOnce({ ok: false, response: new Response(null, { status: 403 }) });
  expect((await GET(req)).status).toBe(403);
  expect(auth).toHaveBeenCalled();
});

it("does not publish a list if the caller changed tenant", async () => {
  gate.mockResolvedValueOnce(allowed()).mockResolvedValueOnce({ ...allowed(), tenantId: id(9) });
  await failsClosed();
});

it("allows authorised reads of a verified ownerless tenant without giving owner controls", async () => {
  gate.mockResolvedValue({ ...allowed(), ownerProfileId: null, isOwner: false });
  tables.tenants = [{ id: tenant, owner_profile_id: null }];
  tables.profiles[0].admin_role_id = role;
  const response = await GET(req);
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data.callerIsOwner).toBe(false);
  expect(data.admins.every((admin: Row) => admin.isOwner === false)).toBe(true);
  failed = "tenants";
  await failsClosed();
});

it("rejects a non-owner missing the role needed to evaluate permissions", async () => {
  tables.profiles[1].admin_role_id = null;
  await failsClosed();
});

it("lists the sole owner after all unheld roles were deleted", async () => {
  tables.profiles = [profile(owner)];
  tables.tenant_roles = [];
  tables.tenant_role_permissions = [];
  const response = await GET(req);
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    callerIsOwner: true, admins: [{ id: owner, isOwner: true }], roles: [], permissions: [],
  });
});
