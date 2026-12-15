import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const { calls, state } = vi.hoisted(() => ({
  calls: [] as string[],
  state: {
    rpcError: null as { message: string } | null,
    deleteError: null as { message: string } | null,
  },
}));

function client(label: string) {
  return {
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
});

describe("delete-admin: ban, then the caller's RPC, then deleteUser", () => {
  it("bans before prepare_admin_delete and deletes only after it", async () => {
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(calls).toEqual([
      "adminClient.ban:876000h",
      "callerClient.rpc:prepare_admin_delete",
      "adminClient.deleteUser",
    ]);
  });

  it("a refused RPC unbans the account and deletes nothing", async () => {
    state.rpcError = { message: "This admin has recorded activity." };
    const res = await POST(req());
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("This admin has recorded activity.");
    expect(calls).toEqual([
      "adminClient.ban:876000h",
      "callerClient.rpc:prepare_admin_delete",
      "adminClient.ban:none",
    ]);
  });

  it("a failed deleteUser leaves the account banned and asks to press Delete again", async () => {
    state.deleteError = { message: "boom" };
    const res = await POST(req());
    expect(res.status).toBe(500);
    expect((await res.json()).error).toMatch(/press Delete again/);
    expect(calls).not.toContain("adminClient.ban:none");
  });
});
