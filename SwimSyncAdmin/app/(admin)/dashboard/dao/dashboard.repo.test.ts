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

import { countOverview, loadClaimedPaid, loadOverdue, loadUnassigned } from "./dashboard.repo";

describe("every dashboard figure is counted by the server — a fetched list stops at 1000 rows (§7.70)", () => {
  beforeEach(() => void (log.length = 0));

  it("five head counts, in the order the overview labels them", async () => {
    await countOverview();
    const head = (column: string) => ["select", column, { count: "exact", head: true }];
    expect(log).toEqual([
      ["from", "students"], head("id"), ["eq", "is_active", true],
      ["from", "parent_tenants"], head("parent_id"), ["eq", "is_active", true],
      ["from", "classes"], head("id"), ["eq", "is_active", true],
      ["from", "coaches"], head("id"), ["is", "disabled_at", null],
      ["from", "locations"], head("id"), ["is", "archived_at", null],
    ]);
  });

  it("the to-do lists fetch a few names and an exact count; overdue leaves out claimed", async () => {
    await loadUnassigned();
    await loadOverdue();
    await loadClaimedPaid();
    expect(log.filter((c) => c[0] === "select").map((c) => c[2])).toEqual(Array(3).fill({ count: "exact" }));
    expect(log).toContainEqual(["eq", "is_overdue", true]);
    expect(log).toContainEqual(["is", "paid_claimed_at", null]);
    expect(log).toContainEqual(["not", "paid_claimed_at", "is", null]);
  });
});
