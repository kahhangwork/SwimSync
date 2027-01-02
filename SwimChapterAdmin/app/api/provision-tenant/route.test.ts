import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { calls, state } = vi.hoisted(() => ({
  calls: [] as string[],
  state: {
    existing: null as { id: string; tenant_id: string | null; role: string } | null,
  },
}));

function chain(result: unknown): unknown {
  const self: Record<string, unknown> = {};
  for (const m of ["select", "eq", "delete"]) self[m] = () => self;
  self.single = async () => result;
  self.maybeSingle = async () => result;
  self.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return self;
}

function rpcFor(label: string) {
  return vi.fn((name: string) => {
    calls.push(`${label}.rpc:${name}`);
    return chain({ data: { tenant_id: "tenant-new", slug: "orcas", join_code: "ABC123" }, error: null });
  });
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "platform" } } })) },
    rpc: rpcFor("callerClient"),
  })),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn((t: string) => {
      calls.push(`adminClient.from:${t}`);
      return chain(
        t === "profiles" && calls.filter((c) => c === "adminClient.from:profiles").length === 1
          ? { data: { role: "platform_admin" }, error: null }
          : { data: state.existing, error: null },
      );
    }),
    rpc: rpcFor("adminClient"),
    auth: {
      admin: {
        generateLink: vi.fn(async () => ({ data: { properties: { action_link: "https://link" } }, error: null })),
      },
    },
  })),
}));
vi.mock("@/lib/staffInvitation", () => ({
  mintStaffInvitation: vi.fn(async () => ({ ok: true, nonce: "n1" })),
}));
vi.mock("@/lib/inviteEmail", () => ({
  sendInviteEmail: vi.fn(async () => ({ sent: true })),
}));

import { POST } from "./route";

const req = () =>
  ({
    url: "https://admin.example/api/provision-tenant",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => ({ businessName: "Orcas", adminName: "Ada", adminEmail: "ada@example.com" }),
  }) as unknown as NextRequest;

beforeEach(() => {
  calls.length = 0;
  state.existing = null;
});

describe("provision-tenant", () => {
  it("an email that already has a profile is refused with 409 and provision_tenant never runs", async () => {
    state.existing = { id: "p1", tenant_id: "tenant-old", role: "tenant_admin" };
    const res = await POST(req());
    expect(res.status).toBe(409);
    expect((await res.json()).existingTenantId).toBe("tenant-old");
    expect(calls.some((c) => c.endsWith("rpc:provision_tenant"))).toBe(false);
  });

  it("provision_tenant runs on the caller's client, never the service role", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(calls).toContain("callerClient.rpc:provision_tenant");
    expect(calls).not.toContain("adminClient.rpc:provision_tenant");
  });
});
