import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { state, ban } = vi.hoisted(() => ({
  state: {
    staff: { data: [] as { id: string; email: string; role: string }[] | null, error: null as { message: string } | null },
  },
  ban: vi.fn(),
}));

function chain(result: () => unknown): unknown {
  const self: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in"]) self[m] = () => self;
  self.single = async () => ({ data: { role: "platform_admin" }, error: null });
  self.then = (resolve: (v: unknown) => unknown) => resolve(result());
  return self;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "platform" } } })) },
    rpc: vi.fn(async () => ({ data: null, error: null })),
  })),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn(() => chain(() => state.staff)),
    auth: {
      admin: {
        updateUserById: ban,
        getUserById: vi.fn(async () => ({ data: { user: { banned_until: "2999-01-01T00:00:00Z" } } })),
      },
    },
  })),
}));

import { POST } from "./route";

const req = () =>
  ({
    url: "https://admin.example/api/suspend-tenant",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => ({ tenantId: "tenant-A" }),
  }) as unknown as NextRequest;

beforeEach(() => {
  ban.mockResolvedValue({ error: null });
  state.staff = { data: [{ id: "c1", email: "coach@example.com", role: "coach" }], error: null };
});

describe("suspend-tenant: the staff ban half", () => {
  it("a failed staff query is a 500 asking to press Suspend again, not a zero-ban success", async () => {
    state.staff = { data: null, error: { message: "timeout" } };
    const bans = ban.mock.calls.length;
    const res = await POST(req());
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/press Suspend again/);
    expect(ban.mock.calls.length - bans).toBe(0);
  });

  it("a readable staff list is banned and counted", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true, banned: 1 });
  });
});
