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

import { fetchInvoiceMonths, fetchMayNotHaveArrived, fetchPendingDebits } from "./invoices.repo";

beforeEach(() => {
  log.length = 0;
});

describe("fetchPendingDebits", () => {
  it("reads one tenant's pending debits, and only debits", () => {
    fetchPendingDebits("tenant-A");
    expect(log).toEqual([
      ["from", "parent_tenant_balances"],
      ["select", "parent_id, tenant_id, debit_balance, parents(profiles(full_name))"],
      ["eq", "tenant_id", "tenant-A"],
      ["gt", "debit_balance", 0],
    ]);
  });
});

describe("fetchMayNotHaveArrived", () => {
  it("fetchMayNotHaveArrived — one tenant's MAY_HAVE_SENT invoices, oldest claim first", () => {
    fetchMayNotHaveArrived("tenant-A");
    expect(log).toEqual([
      ["from", "invoices"],
      ["select", "id, billing_month, reference_number, invoice_email_claimed_at, parents(profiles(full_name))"],
      ["eq", "tenant_id", "tenant-A"],
      ["eq", "invoice_email_state", "MAY_HAVE_SENT"],
      ["order", "invoice_email_claimed_at", { ascending: true }],
    ]);
  });
});

describe("fetchInvoiceMonths — bounded under the row cap", () => {
  it("fetchInvoiceMonths — one tenant's months from the lower bound, newest first", () => {
    fetchInvoiceMonths("tenant-A", "2026-06");
    expect(log).toEqual([
      ["from", "invoices"],
      ["select", "billing_month"],
      ["eq", "tenant_id", "tenant-A"],
      ["gte", "billing_month", "2026-06"],
      ["order", "billing_month", { ascending: false }],
    ]);
  });
});
