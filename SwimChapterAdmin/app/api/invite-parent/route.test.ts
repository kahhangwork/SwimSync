import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { calls, state, send } = vi.hoisted(() => ({
  calls: [] as string[],
  state: {
    existingProfile: null as { id: string; role: string } | null,
    lastSignInAt: null as string | null,
  },
  send: vi.fn(),
}));

function chain(table: string): unknown {
  const self: Record<string, unknown> = {};
  for (const m of ["select", "eq", "in"]) self[m] = () => self;
  const result =
    table === "students"
      ? { data: { id: "s1", full_name: "Kid", tenant_id: "tenant-A", provisional_contact_name: "Mum", tenants: { display_name: "Orcas" } }, error: null }
      : table === "profiles"
        ? { data: state.existingProfile, error: null }
        : { data: null, count: 2, error: null };
  self.maybeSingle = async () => result;
  self.single = async () => ({ data: { role: "tenant_admin", tenant_id: "tenant-A", admin_disabled_at: null }, error: null });
  self.then = (resolve: (v: unknown) => unknown) => resolve(result);
  return self;
}

function rpcFor(label: string) {
  return vi.fn(async (name: string) => {
    calls.push(`${label}.rpc:${name}`);
    return { data: name === "link_invited_parent" ? null : true, error: null };
  });
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn(async () => ({ data: { user: { id: "admin" } } })) },
    rpc: rpcFor("callerClient"),
  })),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: vi.fn(() => ({
    from: vi.fn((t: string) => chain(t)),
    rpc: rpcFor("adminClient"),
    auth: {
      admin: {
        getUserById: vi.fn(async () => ({ data: { user: { last_sign_in_at: state.lastSignInAt } } })),
        generateLink: vi.fn(async () => {
          calls.push("generateLink");
          return { data: { user: { id: "new-parent" }, properties: { action_link: "https://link" } }, error: null };
        }),
        deleteUser: vi.fn(async () => ({ error: null })),
      },
    },
  })),
}));
vi.mock("@/lib/parentInviteEmail", () => ({ sendParentInviteEmail: send }));

import { POST } from "./route";

const req = () =>
  ({
    url: "https://admin.example/api/invite-parent",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => ({ student_id: "s1", email: "mum@example.com" }),
  }) as unknown as NextRequest;

beforeEach(() => {
  calls.length = 0;
  state.existingProfile = null;
  state.lastSignInAt = null;
  send.mockResolvedValue({ sent: true });
});

describe("invite-parent: link_invited_parent runs as the caller", () => {
  it("a new parent is linked on the caller's client, never the service role", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(calls).toContain("callerClient.rpc:link_invited_parent");
    expect(calls).not.toContain("adminClient.rpc:link_invited_parent");
  });

  it("an existing parent is linked on the caller's client, never the service role", async () => {
    state.existingProfile = { id: "p1", role: "parent" };
    await POST(req());
    expect(calls).toContain("callerClient.rpc:link_invited_parent");
    expect(calls).not.toContain("adminClient.rpc:link_invited_parent");
  });
});

describe("invite-parent: an existing parent account is re-invited only if they never signed in", () => {
  it("a parent who has signed in is linked with no invite and emailed:false", async () => {
    state.existingProfile = { id: "p1", role: "parent" };
    state.lastSignInAt = "2026-07-01T00:00:00Z";
    const sends = send.mock.calls.length;
    const res = await POST(req());
    const body = await res.json();
    expect(body).toMatchObject({ success: true, emailed: false, alreadyRegistered: true });
    expect(calls).not.toContain("generateLink");
    expect(send.mock.calls.length - sends).toBe(0);
  });

  it("a parent who never signed in gets a fresh invite actually sent", async () => {
    state.existingProfile = { id: "p1", role: "parent" };
    const sends = send.mock.calls.length;
    const res = await POST(req());
    const body = await res.json();
    expect(body).toMatchObject({ success: true, resent: true, emailed: true });
    expect(calls).toContain("generateLink");
    expect(send.mock.calls.length - sends).toBe(1);
  });
});
