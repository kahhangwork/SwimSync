import { beforeEach, describe, expect, it } from "vitest";
import { expectedLogin, FIX_BATCH, settleStaffLogin, settleStaffLogins } from "./staffLogins";
import { FOREVER, SCHOOL, StaffWorld } from "./testing/staffWorld";

const GATE_CALLS = 3;
const LIMIT = 50 - GATE_CALLS;

let world: StaffWorld;
const ids = (n: number) => Array.from({ length: n }, (_, i) => `c${String(i).padStart(2, "0")}`);

async function runAll(fix = true) {
  const rows = [];
  let after: string | null = null;
  do {
    world.calls = 0;
    const batch = await settleStaffLogins(world.client(), SCHOOL, { fix, after });
    rows.push(...batch.rows);
    after = batch.next;
  } while (after);
  return rows;
}

beforeEach(() => {
  world = new StaffWorld();
});

describe("expectedLogin", () => {
  const admin = { role: "tenant_admin" as const };
  const coach = { role: "coach" as const, adminDisabled: false };
  it.each([
    ["an active coach", { ...coach, coach: "active" as const }, "allowed"],
    ["a coach with no coach record", { ...coach, coach: "none" as const }, "allowed"],
    ["a disabled coach", { ...coach, coach: "disabled" as const }, "blocked"],
    ["an active admin", { ...admin, adminDisabled: false, coach: "none" as const }, "allowed"],
    ["an active admin whose coaching is disabled", { ...admin, adminDisabled: false, coach: "disabled" as const }, "allowed"],
    ["a deactivated admin", { ...admin, adminDisabled: true, coach: "none" as const }, "blocked"],
    ["a deactivated admin who still coaches", { ...admin, adminDisabled: true, coach: "active" as const }, "allowed"],
    ["a deactivated admin whose coaching is disabled", { ...admin, adminDisabled: true, coach: "disabled" as const }, "blocked"],
  ])("%s", (_name, staff, wanted) => {
    expect(expectedLogin(staff, false)).toBe(wanted);
    expect(expectedLogin(staff, true)).toBe("blocked");
  });
});

describe("settleStaffLogins", () => {
  it.each([23, 24, 60])("suspends and reactivates %i staff inside 50 calls a request", async n => {
    for (const id of ids(n)) world.coach(id);
    world.coach("disabled-before", true);
    world.limit = LIMIT;
    world.suspended[SCHOOL] = "2026-01-01";
    expect((await runAll()).every(r => r.verified)).toBe(true);
    expect(ids(n).every(world.blocked)).toBe(true);

    world.suspended[SCHOOL] = null;
    expect((await runAll()).every(r => r.verified)).toBe(true);
    expect(ids(n).some(world.blocked)).toBe(false);
    expect(world.blocked("disabled-before")).toBe(true);
  });

  it("stays inside 50 calls a request when every decision keeps changing and one read fails", async () => {
    for (const id of ids(FIX_BATCH + 1)) world.coach(id);
    world.suspended[SCHOOL] = "2026-01-01";
    world.limit = LIMIT;
    world.onWrite = () => {
      if (world.writes.length === 1) world.failOnce = "coaches";
      if (world.writes.length === FIX_BATCH) world.suspended[SCHOOL] = null;
      if (world.writes.length === FIX_BATCH * 2) world.suspended[SCHOOL] = "2026-01-02";
      return { error: null };
    };
    const batch = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(world.calls).toBe(43);
    expect(batch.suspended).toBe(true);
    expect(batch.rows.every(r => r.verified && r.expected === "blocked")).toBe(true);
    expect(world.blocked("c00")).toBe(true);
  });

  it("a reactivation cut off part way is finished by the next run", async () => {
    for (const id of ids(10)) world.coach(id);
    for (const id of ids(10)) world.bans.set(id, FOREVER);
    world.limit = 11;
    await expect(settleStaffLogins(world.client(), SCHOOL, { fix: true })).rejects.toThrow();
    const done = ids(10).filter(id => !world.blocked(id));
    expect(done.length).toBeGreaterThan(0);
    expect(done.length).toBeLessThan(FIX_BATCH);
    world.limit = Infinity;
    expect((await runAll()).every(r => r.verified)).toBe(true);
    expect(ids(10).some(world.blocked)).toBe(false);
  });

  it("one failed second look at the school does not leave a newer suspension undone", async () => {
    for (const id of ids(2)) world.coach(id);
    for (const id of ids(2)) world.bans.set(id, FOREVER);
    world.onWrite = () => {
      if (!world.suspended[SCHOOL]) {
        world.suspended[SCHOOL] = "2026-01-02";
        world.failOnce = "tenants";
      }
      return { error: null };
    };
    await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(ids(2).every(world.blocked)).toBe(true);
  });

  it("carries on past a login that keeps failing, and names it", async () => {
    for (const id of ids(24)) world.coach(id);
    world.suspended[SCHOOL] = "2026-01-01";
    world.onWrite = id => ({ error: id === "c03" ? { message: "boom" } : null });
    const rows = await runAll();
    expect(rows).toHaveLength(24);
    expect(rows.filter(r => !r.verified).map(r => [r.id, r.actual])).toEqual([["c03", "allowed"]]);
    expect(ids(24).filter(id => !world.blocked(id))).toEqual(["c03"]);
  });

  it("a run cut off part way is finished by the next run, which rewrites nothing already done", async () => {
    for (const id of ids(10)) world.coach(id);
    world.suspended[SCHOOL] = "2026-01-01";
    world.limit = 11;
    await expect(settleStaffLogins(world.client(), SCHOOL, { fix: true })).rejects.toThrow();
    const done = ids(10).filter(world.blocked);
    expect(done.length).toBeGreaterThan(0);
    expect(done.length).toBeLessThan(FIX_BATCH);
    world.limit = Infinity;
    world.writes = [];
    expect((await runAll()).every(r => r.verified)).toBe(true);
    expect(world.writes.some(w => done.includes(w.split(":")[0]))).toBe(false);
    expect(ids(10).every(world.blocked)).toBe(true);
  });

  it.each(["error", "throw"] as const)("a final read that fails (%s) is not a success, even though the write worked", async outcome => {
    world.coach("c00");
    world.bans.set("c00", FOREVER);
    world.onRead = () => outcome;
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(world.blocked("c00")).toBe(false);
    expect(rows).toMatchObject([{ expected: "allowed", actual: null, verified: false }]);
  });

  it.each([
    ["a block that has run out", "2000-01-01T00:00:00Z", "allowed"],
    ["a block date that cannot be read", "soon", null],
    ["a block that ends tomorrow", new Date(Date.now() + 86_400_000).toISOString(), null],
  ])("%s does not count as blocked", async (_name, until, actual) => {
    world.coach("c00", true);
    world.bans.set("c00", until);
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: false });
    expect(rows).toMatchObject([{ expected: "blocked", actual, verified: false }]);
  });

  it("a short block is made lasting", async () => {
    world.coach("c00", true);
    world.bans.set("c00", new Date(Date.now() + 60_000).toISOString());
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(rows[0].verified).toBe(true);
    expect(world.blocked("c00")).toBe(true);
  });

  it("a missing sign-in account needs attention", async () => {
    world.coach("c00");
    world.bans.delete("c00");
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(rows).toMatchObject([{ actual: null, verified: false }]);
  });

  it("a write that reports an error but worked is judged by what the login says", async () => {
    world.coach("c00");
    world.suspended[SCHOOL] = "2026-01-01";
    world.onWrite = () => ({ error: { message: "timeout" }, keep: true });
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(rows[0].verified).toBe(true);
  });

  it("a coach disabled while the school is being reactivated ends blocked", async () => {
    for (const id of ids(3)) world.coach(id);
    for (const id of ids(3)) world.bans.set(id, FOREVER);
    world.onWrite = id => {
      if (id === "c01" && !world.coaches[1].disabled_at) world.coaches[1].disabled_at = "2026-01-02";
      return { error: null };
    };
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(ids(3).map(world.blocked)).toEqual([false, true, false]);
    expect(rows.every(r => r.verified)).toBe(true);
  });

  it("a correction that lands after a newer disable is corrected again", async () => {
    world.coach("c00");
    world.suspended[SCHOOL] = "2026-01-01";
    world.onWrite = () => {
      if (world.writes.length === 1) world.suspended[SCHOOL] = null;
      if (world.writes.length === 2) world.coaches[0].disabled_at = "2026-01-02";
      return { error: null };
    };
    const { rows } = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(rows).toMatchObject([{ expected: "blocked", verified: true }]);
    expect(world.blocked("c00")).toBe(true);
  });

  it("a school suspended while it is being reactivated ends blocked", async () => {
    for (const id of ids(3)) world.coach(id);
    for (const id of ids(3)) world.bans.set(id, FOREVER);
    world.onWrite = id => {
      if (id === "c02") world.suspended[SCHOOL] = "2026-01-02";
      return { error: null };
    };
    const batch = await settleStaffLogins(world.client(), SCHOOL, { fix: true });
    expect(batch.suspended).toBe(true);
    expect(ids(3).every(world.blocked)).toBe(true);
  });

  it("never touches another school's staff", async () => {
    world.coach("c00");
    world.coach("c01", false, "school-b");
    world.suspended[SCHOOL] = "2026-01-01";
    const rows = await runAll();
    expect(rows.map(r => r.id)).toEqual(["c00"]);
    expect(world.writes).toEqual(["c00:876000h"]);
    expect(await settleStaffLogin(world.client(), SCHOOL, "c01")).toBeNull();
    expect(world.blocked("c01")).toBe(false);
  });

  it.each(["tenants", "profiles", "coaches"])("changes nothing when %s cannot be read", async table => {
    world.coach("c00", true);
    world.failTable = table;
    await expect(settleStaffLogins(world.client(), SCHOOL, { fix: true })).rejects.toThrow();
    expect(await settleStaffLogin(world.client(), SCHOOL, "c00")).toBeNull();
    expect(world.writes).toEqual([]);
  });

  it("a check only reads, and reports what is wrong", async () => {
    for (const id of ids(40)) world.coach(id);
    world.bans.set("c35", FOREVER);
    world.limit = LIMIT;
    const rows = await runAll(false);
    expect(rows).toHaveLength(40);
    expect(rows.filter(r => !r.verified).map(r => r.id)).toEqual(["c35"]);
    expect(world.writes).toEqual([]);
  });

  it("a check does not confirm logins it read before the school was suspended", async () => {
    for (const id of ids(2)) {
      world.coach(id);
      world.bans.set(id, FOREVER);
    }
    world.onRead = id => {
      if (id === "c01") {
        world.bans.set("c00", null);
        world.suspended[SCHOOL] = "2026-01-02";
      }
      return "ok";
    };
    const batch = await settleStaffLogins(world.client(), SCHOOL, { fix: false });
    expect(batch.suspended).toBe(true);
    expect(batch.rows).toMatchObject([
      { expected: "blocked", actual: null, verified: false },
      { expected: "blocked", actual: null, verified: false },
    ]);
  });

  it("a school with no staff has nothing left to do", async () => {
    expect(await settleStaffLogins(world.client(), SCHOOL, { fix: true })).toEqual({
      success: true, suspended: false, total: 0, rows: [], next: null,
    });
  });
});
