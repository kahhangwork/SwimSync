import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const { calls, refusal } = vi.hoisted(() => ({
  calls: [] as string[],
  refusal: { current: null as unknown },
}));

function recorder(name: string): unknown {
  const fn = (...args: unknown[]) => {
    calls.push(`${name}(${args.length})`);
    return recorder(`${name}()`);
  };
  return new Proxy(fn, {
    get: (_t, key) => {
      if (key === "then") return undefined;
      return recorder(`${name}.${String(key)}`);
    },
  });
}

vi.mock("@/lib/adminManagementGate", () => ({
  BAN_FOREVER: "876000h",
  requireArea: vi.fn(async () => ({
    ok: true,
    callerId: "co-admin",
    tenantId: "tenant-A",
    ownerProfileId: "owner",
    isOwner: false,
    adminClient: recorder("adminClient"),
    callerClient: recorder("callerClient"),
  })),
  refuseOwnerTarget: vi.fn(() => refusal.current),
  isPureAdmin: vi.fn(async () => {
    calls.push("isPureAdmin");
    return true;
  }),
}));
vi.mock("@/lib/coAdminInviteEmail", () => ({
  sendCoAdminInviteEmail: vi.fn(async () => {
    calls.push("sendCoAdminInviteEmail");
    return { sent: true };
  }),
}));

import { POST as deleteAdmin } from "./delete-admin/route";
import { POST as deactivateAdmin } from "./deactivate-admin/route";
import { POST as reactivateAdmin } from "./reactivate-admin/route";
import { POST as removeAdminRole } from "./remove-admin-role/route";
import { POST as resendAdminInvite } from "./resend-admin-invite/route";

const req = () =>
  ({
    url: "https://admin.example/api/x",
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => ({ profileId: "owner" }),
  }) as unknown as NextRequest;

beforeEach(() => {
  calls.length = 0;
  refusal.current = NextResponse.json({ error: "The business owner cannot be changed here." }, { status: 403 });
});

const routes = [
  ["delete-admin", deleteAdmin],
  ["deactivate-admin", deactivateAdmin],
  ["reactivate-admin", reactivateAdmin],
  ["remove-admin-role", removeAdminRole],
  ["resend-admin-invite", resendAdminInvite],
] as const;

describe("an admin-management route refuses an owner target BEFORE any side effect (§7.293)", () => {
  it.each(routes)("%s: the refusal is returned and nothing was called", async (_name, post) => {
    const res = await post(req());
    expect(res.status).toBe(403);
    expect(calls).toEqual([]);
  });

  it.each(routes)("%s: with no refusal the route does act, so the recorder sees calls", async (_name, post) => {
    refusal.current = null;
    await post(req()).catch(() => undefined);
    expect(calls.length).toBeGreaterThan(0);
  });
});
