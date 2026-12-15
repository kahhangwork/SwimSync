import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { NextRequest } from "next/server";

const { state } = vi.hoisted(() => ({
  state: {
    profile: { role: "tenant_admin", tenant_id: "tenant-A" } as { role: string; tenant_id: string | null },
  },
}));

function chain(result: unknown): unknown {
  const self: Record<string, unknown> = {};
  for (const m of ["select", "eq"]) self[m] = () => self;
  self.single = async () => result;
  return self;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "caller" } } })) },
    rpc: vi.fn(async () => ({ data: true, error: null })),
  })),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn(() => chain({ data: state.profile, error: null })),
  })),
}));

import { POST } from "./route";

const fetchMock = vi.fn(async (..._args: unknown[]) => new Response(JSON.stringify({ ok: true }), { status: 200 }));

const req = (body: unknown) =>
  ({
    url: "https://admin.example/api/generate-invoices",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => body,
  }) as unknown as NextRequest;

function engineBody(first: number) {
  const init = fetchMock.mock.calls[first][1] as { body: string };
  return JSON.parse(init.body);
}

beforeEach(() => {
  process.env.CRON_SECRET = "secret";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example";
  vi.stubGlobal("fetch", fetchMock);
  state.profile = { role: "tenant_admin", tenant_id: "tenant-A" };
});
afterEach(() => vi.unstubAllGlobals());

describe("generate-invoices: the billed tenant", () => {
  it("a tenant admin naming another tenant in the body still bills their own profile's tenant", async () => {
    const first = fetchMock.mock.calls.length;
    const res = await POST(req({ billing_month: "2026-11", tenant_id: "tenant-B" }));
    expect(res.status).toBe(200);
    expect(engineBody(first)).toMatchObject({ mode: "manual", billing_month: "2026-11", tenant_id: "tenant-A", requested_by: "caller" });
  });

  it("a platform admin bills the tenant they name", async () => {
    state.profile = { role: "platform_admin", tenant_id: null };
    const first = fetchMock.mock.calls.length;
    await POST(req({ billing_month: "2026-11", tenant_id: "tenant-B" }));
    expect(engineBody(first).tenant_id).toBe("tenant-B");
  });

  it("never sends force to the engine", async () => {
    const first = fetchMock.mock.calls.length;
    await POST(req({ billing_month: "2026-11", force: true }));
    expect(engineBody(first)).not.toHaveProperty("force");
  });
});
