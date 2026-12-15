import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { calls, state } = vi.hoisted(() => ({
  calls: [] as string[],
  state: {
    rpcResult: { data: null as unknown, error: null as { message: string } | null },
    pure: true,
    banError: null as { message: string } | null,
    bannedUntil: null as string | null,
  },
}));

function client(label: string) {
  return {
    rpc: vi.fn(async (name: string) => {
      calls.push(`${label}.rpc:${name}`);
      return state.rpcResult;
    }),
    auth: {
      admin: {
        updateUserById: vi.fn(async (_id: string, attrs: { ban_duration: string }) => {
          calls.push(`${label}.ban:${attrs.ban_duration}`);
          return { error: state.banError };
        }),
        getUserById: vi.fn(async () => {
          calls.push(`${label}.getUserById`);
          return { data: { user: { banned_until: state.bannedUntil } } };
        }),
      },
    },
  };
}

vi.mock("@/lib/adminManagementGate", () => ({
  BAN_FOREVER: "876000h",
  requireArea: vi.fn(async () => ({
    ok: true,
    callerId: "owner",
    tenantId: "tenant-A",
    ownerProfileId: "owner",
    isOwner: true,
    adminClient: client("adminClient"),
    callerClient: client("callerClient"),
  })),
  refuseOwnerTarget: vi.fn(() => null),
  isPureAdmin: vi.fn(async () => state.pure),
}));

import { POST } from "./route";

const req = () =>
  ({
    url: "https://admin.example/api/deactivate-admin",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => ({ profileId: "co-admin" }),
  }) as unknown as NextRequest;

beforeEach(() => {
  calls.length = 0;
  state.rpcResult = { data: null, error: null };
  state.pure = true;
  state.banError = null;
  state.bannedUntil = "2999-01-01T00:00:00Z";
});

describe("deactivate-admin: suspend as the caller, then a read-back ban", () => {
  it("runs deactivate_admin on the caller's client, never the service role", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(calls).toContain("callerClient.rpc:deactivate_admin");
    expect(calls).not.toContain("adminClient.rpc:deactivate_admin");
  });

  it("still bans a pure admin when the RPC reports a no-op", async () => {
    state.rpcResult = { data: { changed: false, noop: true }, error: null };
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(calls).toContain("adminClient.ban:876000h");
    await expect(res.json()).resolves.toEqual({ success: true, banned: true });
  });

  it("a ban that does not read back fails loudly with press Deactivate again", async () => {
    state.bannedUntil = null;
    const res = await POST(req());
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/press Deactivate again/);
  });

  it("a ban whose read-back is in the past also fails loudly", async () => {
    state.bannedUntil = "2000-01-01T00:00:00Z";
    const res = await POST(req());
    expect(res.status).toBe(500);
  });

  it("an admin who coaches is suspended but never banned", async () => {
    state.pure = false;
    const res = await POST(req());
    await expect(res.json()).resolves.toEqual({ success: true, banned: false });
    expect(calls.some((c) => c.includes(".ban:"))).toBe(false);
  });
});
