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

import { insertCoachRate, loadCoaches, loadPayouts } from "./wages.repo";
import { generateCoachPayouts, markPayoutPaid } from "./wages.rpc";

beforeEach(() => {
  log.length = 0;
});

describe("wages money reads", () => {
  it("loadPayouts reads one tenant's month, with its items", () => {
    loadPayouts("tenant-A", "2026-09");
    expect(log).toEqual([
      ["from", "coach_payouts"],
      [
        "select",
        "id, coach_id, gross_amount, status, coach_payout_items(id, lesson_session_id, class_title, session_date, basis, minutes, amount, is_adjustment, original_period)",
      ],
      ["eq", "tenant_id", "tenant-A"],
      ["eq", "period_month", "2026-09"],
    ]);
  });

  it("loadCoaches reads one tenant's coaches with every rate and its role", () => {
    loadCoaches("tenant-A");
    expect(log).toEqual([
      ["from", "coaches"],
      ["select", "id, profiles(full_name), coach_rates(amount, unit_minutes, effective_from, role)"],
      ["eq", "tenant_id", "tenant-A"],
    ]);
  });
});

describe("wages RPCs", () => {
  it("generateCoachPayouts passes its args through untouched", () => {
    generateCoachPayouts({ p_tenant_id: "tenant-A", p_period_month: "2026-09" });
    expect(log).toEqual([
      ["rpc", "generate_coach_payouts", { p_tenant_id: "tenant-A", p_period_month: "2026-09" }],
    ]);
  });

  it("markPayoutPaid passes its args through untouched", () => {
    markPayoutPaid({ p_payout_id: "payout-1" });
    expect(log).toEqual([["rpc", "mark_payout_paid", { p_payout_id: "payout-1" }]]);
  });
});

describe("insertCoachRate — a new effective-dated row", () => {
  it("insertCoachRate inserts the row with its role and never updates or upserts", () => {
    const row = { coach_id: "c1", amount: 30, unit_minutes: 45, effective_from: "2026-12-01", role: "shadow" as const };
    insertCoachRate(row);
    expect(log).toEqual([
      ["from", "coach_rates"],
      ["insert", { coach_id: "c1", amount: 30, unit_minutes: 45, effective_from: "2026-12-01", role: "shadow" }],
    ]);
  });
});
