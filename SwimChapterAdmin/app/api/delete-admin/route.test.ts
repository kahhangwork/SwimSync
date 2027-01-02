import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { calls, state } = vi.hoisted(() => ({
  calls: [] as string[],
  state: {
    rpcError: null as { message: string } | null,
    deleteError: null as { message: string } | null,
    settled: { verified: true, adminDisabled: true } as { verified: boolean; adminDisabled?: boolean } | null,
  },
}));

function client(label: string) {
  const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: { id: "co-admin" }, error: null }) };
  return {
    from: () => query,
    rpc: vi.fn(async (name: string) => {
      calls.push(`${label}.rpc:${name}`);
      return { data: null, error: state.rpcError };
    }),
    auth: {
      admin: {
        updateUserById: vi.fn(async (_id: string, attrs: { ban_duration: string }) => {
          calls.push(`${label}.ban:${attrs.ban_duration}`);
          return { error: null };
        }),
        deleteUser: vi.fn(async () => {
          calls.push(`${label}.deleteUser`);
          return { error: state.deleteError };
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
  isPureAdmin: vi.fn(async () => true),
}));
vi.mock("@/lib/staffLogins", () => ({
  settleStaffLogin: vi.fn(async (_client: unknown, tenantId: string, profileId: string) => {
    calls.push(`settle:${tenantId}:${profileId}`);
    return state.settled;
  }),
}));

import { POST } from "./route";

const req = () =>
  ({
    url: "https://admin.example/api/delete-admin",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => ({ profileId: "co-admin" }),
  }) as unknown as NextRequest;

beforeEach(() => {
  calls.length = 0;
  state.rpcError = null;
  state.deleteError = null;
  state.settled = { verified: true, adminDisabled: true };
});

describe("delete-admin: ban, then the caller's RPC, then deleteUser", () => {
  it("bans before prepare_admin_delete and deletes only after it", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(calls).toEqual([
      "adminClient.ban:876000h",
      "callerClient.rpc:prepare_admin_delete",
      "callerClient.rpc:deactivate_admin",
      "adminClient.deleteUser",
    ]);
  });

  it("a refused RPC puts the login back to what their record says and deletes nothing", async () => {
    state.rpcError = { message: "This admin has recorded activity." };
    const res = await POST(req());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("This admin has recorded activity.");
    expect(calls).toEqual([
      "adminClient.ban:876000h",
      "callerClient.rpc:prepare_admin_delete",
      "settle:tenant-A:co-admin",
    ]);
  });

  it.each([null, { verified: false }])("a refused RPC says so when the login cannot be confirmed (%j)", async (settled) => {
    state.rpcError = { message: "This admin has recorded activity." };
    state.settled = settled;
    expect((await (await POST(req())).json()).error).toBe(
      "This admin has recorded activity. Their login could not be confirmed. Ask SwimChapter support to check it."
    );
  });

  it("a failed deleteUser records the admin as deactivated, so the block lasts, and asks to press Delete again", async () => {
    state.deleteError = { message: "boom" };
    const res = await POST(req());
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/press Delete again/);
    expect(calls.slice(-2)).toEqual(["adminClient.deleteUser", "settle:tenant-A:co-admin"]);
  });
});
