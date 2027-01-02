import { beforeEach, describe, expect, it, vi } from "vitest";

const { log } = vi.hoisted(() => ({ log: [] as unknown[][] }));

vi.mock("@/lib/supabase", () => {
  const chain: object = new Proxy({}, {
    get(_t, prop) {
      if (prop === "then") return undefined;
      return (...args: unknown[]) => {
        log.push([String(prop), ...args]);
        return chain;
      };
    },
  });
  return { supabase: chain };
});

import { countPendingClaims, loadClaimedPackages, loadClaimedPaid, loadOverdue, loadUnassigned } from "./dashboard.repo";

describe("every dashboard figure is counted by the server — a fetched list stops at 1000 rows (§7.70)", () => {
  beforeEach(() => void (log.length = 0));

  it("parent requests are a head count, so no row is fetched", async () => {
    await countPendingClaims();
    expect(log).toEqual([
      ["from", "student_claims"], ["select", "id", { count: "exact", head: true }], ["eq", "status", "pending"],
    ]);
  });

  it("the to-do lists fetch a few names and an exact count; overdue leaves out claimed", async () => {
    await loadUnassigned();
    await loadOverdue();
    await loadClaimedPaid();
    await loadClaimedPackages();
    expect(log.filter((c) => c[0] === "select").map((c) => c[2])).toEqual(Array(4).fill({ count: "exact" }));
    expect(log).toContainEqual(["eq", "is_overdue", true]);
    expect(log).toContainEqual(["is", "paid_claimed_at", null]);
    expect(log).toContainEqual(["not", "paid_claimed_at", "is", null]);
    expect(log.slice(log.findIndex((c) => c[1] === "parent_packages"))).toContainEqual(["eq", "status", "pending"]);
    expect(log.slice(log.findIndex((c) => c[1] === "parent_packages"))).toContainEqual(["not", "paid_claimed_at", "is", null]);
  });
});
