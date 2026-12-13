import { describe, it, expect, vi, beforeEach } from "vitest";

const { log } = vi.hoisted(() => ({ log: [] as unknown[][] }));

vi.mock("@/lib/supabase", () => {
  const chain: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === "then") return undefined;
        return (...args: unknown[]) => {
          log.push([String(prop), ...args]);
          return chain;
        };
      },
    }
  );
  return { supabase: chain };
});

import { countMetrics } from "./dashboard.repo";

const HEAD = ["select", "id", { count: "exact", head: true }];

describe("countMetrics — every dashboard figure is a server head count (§7.70)", () => {
  beforeEach(() => {
    log.length = 0;
  });

  it("eight head counts, in the positional order useDashboard destructures", async () => {
    await countMetrics();
    expect(log).toEqual([
      ["from", "students"], HEAD, ["eq", "is_active", true],
      ["from", "students"], HEAD, ["eq", "assignment_status", "unassigned"], ["eq", "is_active", true],
      ["from", "invoices"], HEAD, ["eq", "status", "outstanding"],
      ["from", "credit_notes"], HEAD, ["neq", "status", "reversed"],
      ["from", "coaches"], HEAD,
      ["from", "classes"], HEAD, ["eq", "is_active", true],
      ["from", "students"], HEAD, ["eq", "is_active", false],
      ["from", "invoices"], HEAD, ["eq", "is_overdue", true], ["is", "paid_claimed_at", null],
    ]);
  });

  it("no metric is counted in the browser — PostgREST caps rows at 1000 with no error", async () => {
    await countMetrics();
    const selects = log.filter((c) => c[0] === "select");
    expect(selects).toHaveLength(8);
    for (const s of selects) expect(s).toEqual(HEAD);
  });
});
