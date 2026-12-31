import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { FOREVER, SCHOOL, StaffWorld } from "@/lib/testing/staffWorld";

const { state } = vi.hoisted(() => ({
  state: {
    world: null as unknown,
    role: "platform_admin",
    user: { id: "platform" } as { id: string } | null,
    rpc: (() => null) as (name: string, args: Record<string, unknown>) => string | null,
    rpcs: [] as string[],
  },
}));
const world = () => state.world as StaffWorld;

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: {
      getUser: async () => {
        world().spend();
        return { data: { user: state.user } };
      },
    },
    rpc: async (name: string, args: Record<string, unknown>) => {
      world().spend();
      state.rpcs.push(name);
      const message = state.rpc(name, args);
      return { data: null, error: message ? { message } : null };
    },
  }),
}));
vi.mock("@/lib/supabase-admin", () => ({
  createAdminClient: () => {
    const client = world().client();
    const from = client.from.bind(client) as (table: string) => unknown;
    return Object.assign(client, {
      from: (table: string) => {
        const query = from(table) as { select: (columns: string) => unknown };
        const select = query.select;
        query.select = (columns: string) =>
          columns === "role"
            ? { eq: () => ({ single: async () => { world().spend(); return { data: { role: state.role } }; } }) }
            : select(columns);
        return query;
      },
    });
  },
}));

const { gate } = vi.hoisted(() => ({ gate: { refusal: null as unknown } }));
vi.mock("@/lib/adminManagementGate", async (original) => ({
  ...(await original<typeof import("@/lib/adminManagementGate")>()),
  requireArea: async () => ({
    ok: true,
    callerId: "owner",
    tenantId: "school-a",
    ownerProfileId: "owner",
    isOwner: true,
    adminClient: world().client(),
    callerClient: {
      rpc: async (name: string, args: Record<string, unknown>) => {
        state.rpcs.push(name);
        const message = state.rpc(name, args);
        return { data: null, error: message ? { message } : null };
      },
    },
  }),
  refuseOwnerTarget: () => gate.refusal,
}));

import { POST as suspend } from "./suspend-tenant/route";
import { POST as unsuspend } from "./unsuspend-tenant/route";
import { POST as staffLogins } from "./staff-logins/route";
import { POST as disableCoach } from "./disable-coach/route";
import { POST as reactivateCoach } from "./reactivate-coach/route";
import { POST as deactivateAdmin } from "./deactivate-admin/route";
import { POST as reactivateAdmin } from "./reactivate-admin/route";
import { POST as deleteAdmin } from "./delete-admin/route";
import { POST as removeAdminRole } from "./remove-admin-role/route";

async function call(route: (req: NextRequest) => Promise<Response>, body: unknown) {
  const res = await route({
    headers: new Headers({ authorization: "Bearer t" }),
    json: async () => body,
  } as unknown as NextRequest);
  return { status: res.status, json: await res.json() };
}

const person = (id: string) => world().profiles.find((p) => p.id === id)!;
const coach = (id: string) => world().coaches.find((c) => c.profile_id === id)!;

beforeEach(() => {
  state.world = new StaffWorld();
  state.role = "platform_admin";
  state.user = { id: "platform" };
  state.rpcs = [];
  state.rpc = (name, args) => {
    const w = world();
    if (name === "suspend_tenant") w.suspended[SCHOOL] ??= "2026-01-01";
    if (name === "unsuspend_tenant") w.suspended[SCHOOL] = null;
    if (name === "disable_coach") w.coaches.find((c) => c.id === args.p_coach_id)!.disabled_at = "2026-01-01";
    if (name === "reactivate_coach") w.coaches.find((c) => c.id === args.p_coach_id)!.disabled_at = null;
    if (name === "deactivate_admin") person(String(args.p_profile_id)).admin_disabled_at = "2026-01-01";
    if (name === "remove_admin_role") Object.assign(person(String(args.p_profile_id)), { role: "coach", admin_disabled_at: null });
    if (name === "reactivate_admin") person(String(args.p_profile_id)).admin_disabled_at = null;
    return null;
  };
});

describe("suspend and unsuspend a business", () => {
  it.each([23, 24])("%i staff: every request stays inside 50 calls and the rest follow in batches", async (n) => {
    for (let i = 0; i < n; i++) world().coach(`c${String(i).padStart(2, "0")}`);
    world().limit = 50;
    for (const [route, blocked] of [[suspend, true], [unsuspend, false]] as const) {
      world().calls = 0;
      let { status, json } = await call(route, { tenantId: SCHOOL, batched: true });
      expect(status).toBe(200);
      let seen = json.rows.length;
      while (json.next) {
        world().calls = 0;
        ({ status, json } = await call(staffLogins, { tenantId: SCHOOL, after: json.next, fix: true }));
        expect(status).toBe(200);
        seen += json.rows.length;
      }
      expect(seen).toBe(n);
      expect(world().profiles.every((p) => world().blocked(p.id) === blocked)).toBe(true);
    }
  });

  it.each([
    ["suspended", suspend],
    ["unsuspended", unsuspend],
  ])("%s, but an unreadable staff list is a 500 that says where to finish", async (word, route) => {
    world().coach("c1");
    world().failTable = "coaches";
    const { status, json } = await call(route, { tenantId: SCHOOL });
    expect(status).toBe(500);
    expect(json.error).toContain(`was ${word}`);
    expect(json.error).toContain("Check staff logins");
    expect(world().writes).toEqual([]);
  });

  it.each([
    ["more staff than one request can finish", 8],
    ["a login that could not be confirmed", 1],
  ])("a tab from before batches existed is never told it is done: %s", async (_name, n) => {
    for (let i = 0; i < n; i++) world().coach(`c${i}`);
    if (n === 1) world().onRead = () => "error";
    const { status, json } = await call(suspend, { tenantId: SCHOOL });
    expect(status).toBe(500);
    expect(json.error).toMatch(/Reload the page, then choose Check staff logins/);
  });

  it.each([
    ["suspend", suspend, null],
    ["unsuspend", unsuspend, "2026-01-02"],
  ] as const)("a tab from before batches existed is not told %s worked when someone reversed it", async (_name, route, reversed) => {
    world().coach("c1");
    if (route === unsuspend) {
      world().suspended[SCHOOL] = "2026-01-01";
      world().bans.set("c1", FOREVER);
    }
    world().onWrite = () => {
      world().suspended[SCHOOL] = reversed;
      return { error: null };
    };
    expect((await call(route, { tenantId: SCHOOL })).status).toBe(500);
  });

  it("Check staff logins finishes a suspension whose staff list could not be read", async () => {
    world().coach("c1");
    world().failTable = "profiles";
    expect((await call(suspend, { tenantId: SCHOOL, batched: true })).status).toBe(500);
    world().failTable = null;
    expect((await call(staffLogins, { tenantId: SCHOOL, fix: true })).json.rows).toMatchObject([{ verified: true }]);
    expect(world().blocked("c1")).toBe(true);
  });

  it("a refused change touches no login", async () => {
    world().coach("c1");
    state.rpc = () => "no such business";
    expect(await call(suspend, { tenantId: SCHOOL })).toEqual({ status: 400, json: { error: "no such business" } });
    expect(world().writes).toEqual([]);
  });

  it("reactivating a school lets a deactivated admin who still coaches back in, and nobody else who was disabled", async () => {
    world().admin("admin", true);
    world().admin("admin-coach", true, "active");
    world().admin("neither", true, "disabled");
    world().coach("coach", true);
    await call(suspend, { tenantId: SCHOOL });
    expect(world().profiles.every((p) => world().blocked(p.id))).toBe(true);
    await call(unsuspend, { tenantId: SCHOOL });
    expect(world().profiles.filter((p) => !world().blocked(p.id)).map((p) => p.id)).toEqual(["admin-coach"]);
  });
});

describe("staff-logins", () => {
  it.each([
    ["nobody signed in", 401, () => { state.user = null; }],
    ["a business admin", 403, () => { state.role = "tenant_admin"; }],
  ])("refuses %s and touches nothing", async (_who, wanted, arrange) => {
    world().coach("c1");
    world().bans.set("c1", FOREVER);
    arrange();
    for (const route of [staffLogins, suspend, unsuspend]) {
      expect((await call(route, { tenantId: SCHOOL, fix: true })).status).toBe(wanted);
    }
    expect(world().writes).toEqual([]);
    expect(state.rpcs).toEqual([]);
  });

  it("follows the school's state now and never changes it", async () => {
    world().coach("c1");
    world().suspended[SCHOOL] = "2026-01-01";
    const { json } = await call(staffLogins, { tenantId: SCHOOL, fix: true });
    expect(json).toMatchObject({ suspended: true, rows: [{ id: "c1", expected: "blocked", verified: true }] });
    expect(state.rpcs).toEqual([]);
  });

  it("only writes when asked to fix", async () => {
    world().coach("c1");
    world().bans.set("c1", FOREVER);
    const { json } = await call(staffLogins, { tenantId: SCHOOL });
    expect(json.rows).toMatchObject([{ expected: "allowed", actual: "blocked", verified: false }]);
    expect(world().writes).toEqual([]);
  });

  it("an unreadable staff list is a 500", async () => {
    world().failTable = "profiles";
    expect((await call(staffLogins, { tenantId: SCHOOL })).status).toBe(500);
  });
});

describe("one person's access", () => {
  const routes = [
    ["disable-coach", disableCoach, "c1", { coachId: "coach-c1" }, true, /press Disable again/],
    ["reactivate-coach", reactivateCoach, "c1", { coachId: "coach-c1" }, false, /press Reactivate again/],
    ["deactivate-admin", deactivateAdmin, "a1", { profileId: "a1" }, true, /press Deactivate again/],
    ["reactivate-admin", reactivateAdmin, "a1", { profileId: "a1" }, false, /press Reactivate again/],
  ] as const;

  function arrange(blocked: boolean) {
    world().coach("c1", !blocked);
    world().admin("a1", !blocked);
    world().bans.set("a1", blocked ? null : FOREVER);
  }

  it.each(routes)("%s sets the login and confirms it", async (_name, route, id, body, blocked) => {
    arrange(blocked);
    expect((await call(route, body)).status).toBe(200);
    expect(world().blocked(id)).toBe(blocked);
  });

  it.each(routes)("%s: a login that cannot be read back is a 500", async (_name, route, _id, body, blocked, message) => {
    arrange(blocked);
    world().onRead = () => "error";
    const { status, json } = await call(route, body);
    expect(status).toBe(500);
    expect(json.error).toMatch(message);
  });

  it.each([
    ["reactivate-coach", reactivateCoach, { coachId: "coach-c1" }],
    ["reactivate-admin", reactivateAdmin, { profileId: "a1" }],
  ] as const)("%s: a school suspended at the same moment keeps the login blocked and says so", async (_name, route, body) => {
    arrange(false);
    world().onWrite = () => {
      world().suspended[SCHOOL] = "2026-01-01";
      return { error: null };
    };
    expect((await call(route, body)).status).toBe(409);
    expect(world().blocked("c1")).toBe(true);
    expect(world().blocked("a1")).toBe(true);
  });

  it("deactivating again finishes a block that was missed the first time", async () => {
    world().admin("a1", true);
    state.rpc = () => null;
    expect((await call(deactivateAdmin, { profileId: "a1" })).json).toEqual({ success: true, banned: true });
    expect(world().blocked("a1")).toBe(true);
  });

  it("deactivating an admin who coaches leaves their login alone", async () => {
    world().admin("a1", false, "active");
    expect((await call(deactivateAdmin, { profileId: "a1" })).json).toEqual({ success: true, banned: false });
    expect(world().writes).toEqual([]);
  });

  it("disabling the coaching of an already deactivated admin blocks them, and reactivating it lets them back", async () => {
    world().admin("a1", true, "active");
    expect((await call(disableCoach, { coachId: "coach-a1" })).json).toEqual({ success: true, banned: true });
    expect(world().blocked("a1")).toBe(true);
    expect((await call(reactivateCoach, { coachId: "coach-a1" })).status).toBe(200);
    expect(coach("a1").disabled_at).toBeNull();
    expect(world().blocked("a1")).toBe(false);
  });

  it.each([
    ["disable-coach", disableCoach, "c1", { coachId: "coach-c1" }, true],
    ["deactivate-admin", deactivateAdmin, "a1", { profileId: "a1" }, true],
    ["reactivate-admin", reactivateAdmin, "a1", { profileId: "a1" }, false],
  ] as const)("%s: undone by someone else at the same moment is not a success", async (_name, route, id, body, blocked) => {
    arrange(blocked);
    world().onWrite = () => {
      if (id === "c1") coach("c1").disabled_at = null;
      else person("a1").admin_disabled_at = blocked ? null : "2026-01-01";
      return { error: null };
    };
    expect((await call(route, body)).status).toBe(409);
    expect(world().blocked(id)).toBe(!blocked);
  });

  it.each(routes)("%s: undone by someone else never asks to press again, even when the login cannot be read", async (_name, route, id, body, blocked) => {
    arrange(blocked);
    world().onWrite = () => {
      if (id === "c1") coach("c1").disabled_at = blocked ? null : "2026-01-02";
      else person("a1").admin_disabled_at = blocked ? null : "2026-01-02";
      return { error: null };
    };
    world().onRead = () => "error";
    expect((await call(route, body)).status).toBe(409);
  });

  it("reactivating coaching that someone disables again is not a success, even when their admin login stays", async () => {
    world().admin("a1", false, "disabled");
    const change = state.rpc;
    state.rpc = (name, args) => {
      change(name, args);
      coach("a1").disabled_at = "2026-01-02";
      return null;
    };
    expect((await call(reactivateCoach, { coachId: "coach-a1" })).status).toBe(409);
  });

  it.each([
    ["disabled coaching blocks the login", "disabled", true],
    ["active coaching keeps the login", "active", false],
  ] as const)("removing an admin role: %s", async (_name, coaching, blocked) => {
    world().admin("a1", false, coaching);
    expect(await call(removeAdminRole, { profileId: "a1" })).toEqual({ status: 200, json: { success: true } });
    expect(world().blocked("a1")).toBe(blocked);
  });

  it("removing an admin role warns when the login cannot be confirmed, because the role is already gone", async () => {
    world().admin("a1", false, "disabled");
    world().onRead = () => "error";
    const { status, json } = await call(removeAdminRole, { profileId: "a1" });
    expect(status).toBe(200);
    expect(json.warning).toMatch(/could not be confirmed/);
  });

  it.each(["another school's admin", "a parent", "a platform admin"])("deleting %s is refused before anything is written", async (who) => {
    world().admin("x1", false, "none", "school-b");
    if (who !== "another school's admin") {
      Object.assign(person("x1"), who === "a parent" ? { role: "parent", tenant_id: null } : { role: "platform_admin", tenant_id: null });
    }
    state.rpc = () => "not an admin of your business";
    expect((await call(deleteAdmin, { profileId: "x1" })).status).toBe(400);
    expect(world().writes).toEqual([]);
    expect(world().blocked("x1")).toBe(false);
  });

  it("deleting stops when the account cannot be read", async () => {
    world().admin("a1");
    world().failTable = "profiles";
    expect((await call(deleteAdmin, { profileId: "a1" })).status).toBe(500);
    expect(world().writes).toEqual([]);
  });

  it("a lock that reports an error but worked is put back", async () => {
    world().admin("a1");
    world().onWrite = () => ({ error: world().writes.length === 1 ? { message: "timeout" } : null, keep: true });
    expect((await call(deleteAdmin, { profileId: "a1" })).status).toBe(500);
    expect(world().blocked("a1")).toBe(false);
  });

  it("nothing is deleted when the deactivation cannot be recorded, and the login follows the record", async () => {
    world().admin("a1");
    state.rpc = (name) => (name === "deactivate_admin" ? "timeout" : null);
    const { status, json } = await call(deleteAdmin, { profileId: "a1" });
    expect(status).toBe(500);
    expect(json.error).toBe("The account was not deleted: timeout");
    expect(person("a1").admin_disabled_at).toBeNull();
    expect(world().blocked("a1")).toBe(false);
  });

  it("a deletion that fails half way leaves a deactivated admin that Fix logins keeps blocked", async () => {
    world().admin("a1");
    world().onDelete = () => "boom";
    const { status, json } = await call(deleteAdmin, { profileId: "a1" });
    expect(status).toBe(500);
    expect(json.error).toMatch(/deactivated but not yet deleted.*press Delete again/);
    await call(staffLogins, { tenantId: SCHOOL, fix: true });
    expect(world().blocked("a1")).toBe(true);
  });

  it.each([
    ["a deactivated admin stays blocked", true],
    ["an active admin gets back in", false],
  ])("a refused deletion: %s", async (_name, disabled) => {
    world().admin("a1", disabled);
    world().bans.set("a1", disabled ? FOREVER : null);
    state.rpc = () => "This admin has recorded activity.";
    expect(await call(deleteAdmin, { profileId: "a1" })).toEqual({
      status: 400,
      json: { error: "This admin has recorded activity." },
    });
    expect(world().blocked("a1")).toBe(disabled);
  });
});
