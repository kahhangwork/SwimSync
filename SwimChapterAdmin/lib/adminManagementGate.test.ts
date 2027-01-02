import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const h = vi.hoisted(() => ({
  rpcResult: { data: null as unknown, error: null as unknown },
  callerRpc: vi.fn(),
  adminRpc: vi.fn(),
  createClientArgs: [] as unknown[][],
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (...args: unknown[]) => {
    h.createClientArgs.push(args);
    return {
      auth: { getUser: async () => ({ data: { user: { id: "caller" } } }) },
      rpc: h.callerRpc,
    };
  },
}));

vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: () => ({
    rpc: h.adminRpc,
    from: (table: string) => {
      const c = {
        select: () => c,
        eq: () => c,
        single: async () =>
          table === "profiles"
            ? { data: { role: "tenant_admin", tenant_id: "tenant-A", admin_disabled_at: null }, error: null }
            : { data: { owner_profile_id: "owner" }, error: null },
      };
      return c;
    },
  }),
}));

import { requireArea } from "./adminManagementGate";

const req = () =>
  ({ headers: new Headers({ authorization: "Bearer caller-jwt" }) }) as unknown as NextRequest;

beforeEach(() => {
  h.createClientArgs = [];
  h.callerRpc.mockImplementation(async (name: string) => (name === "has_admin_area" ? h.rpcResult : { data: true, error: null }));
  h.adminRpc.mockImplementation(async () => ({ data: true, error: null }));
});

describe("requireArea — asks has_admin_area as the CALLER and passes only on an explicit true", () => {
  it("calls has_admin_area on the caller's own client with the caller's tenant, area and level", async () => {
    h.rpcResult = { data: true, error: null };
    const adminCalls = h.adminRpc.mock.calls.length;
    const callerCalls = h.callerRpc.mock.calls.length;
    const r = await requireArea(req(), "wages", "edit");
    expect(r.ok).toBe(true);
    expect(h.adminRpc.mock.calls.length - adminCalls).toBe(0);
    expect(h.callerRpc.mock.calls.slice(callerCalls)).toContainEqual(["has_admin_area", {
      p_tenant: "tenant-A",
      p_area: "wages",
      p_level: "edit",
    }]);
    expect(JSON.stringify(h.createClientArgs[0])).toContain("Bearer caller-jwt");
  });

  it.each([
    ["false", { data: false, error: null }],
    ["null", { data: null, error: null }],
    ["an error", { data: null, error: { message: "boom" } }],
    ["a truthy non-boolean", { data: "true", error: null }],
  ])("refuses with 403 when the answer is %s", async (_label, result) => {
    h.rpcResult = result;
    const r = await requireArea(req(), "wages", "view");
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.response.status).toBe(403);
      expect(await r.response.json()).toEqual({ error: "Your role doesn't include this." });
    }
  });
});
