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

import { accountingMonths, accountingSummary } from "./accounting.rpc";

beforeEach(() => {
  log.length = 0;
});

describe("accounting RPCs", () => {
  it("accountingSummary passes the tenant and month through untouched", () => {
    accountingSummary({ p_tenant: "tenant-A", p_month: "2026-09" });
    expect(log).toEqual([["rpc", "accounting_summary", { p_tenant: "tenant-A", p_month: "2026-09" }]]);
  });

  it("accountingMonths calls accounting_months with the tenant", () => {
    accountingMonths({ p_tenant: "tenant-A" });
    expect(log).toEqual([["rpc", "accounting_months", { p_tenant: "tenant-A" }]]);
  });
});
