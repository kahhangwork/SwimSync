import { fetchOutstandingInvoices, fetchParentBalances } from "./childProfile.repo";

const mockChain: unknown[][] = [];
jest.mock("@/lib/supabase", () => {
  const proxy: any = new Proxy(
    {},
    {
      get: (_t, name) => {
        if (name === "then") return undefined;
        return (...args: unknown[]) => {
          mockChain.push([name, ...args]);
          return proxy;
        };
      },
    }
  );
  return { supabase: proxy };
});

beforeEach(() => {
  mockChain.length = 0;
});

describe("childProfile.repo money chains", () => {
  it("outstanding invoices: this parent, outstanding, at the child's business", () => {
    fetchOutstandingInvoices("parent-1", "tA");
    expect(mockChain).toEqual([
      ["from", "invoices"],
      ["select", "net_amount"],
      ["eq", "parent_id", "parent-1"],
      ["eq", "status", "outstanding"],
      ["eq", "tenant_id", "tA"],
    ]);
  });

  it("credit: the parent's balance row at the child's business only", () => {
    fetchParentBalances("parent-1", "tA");
    expect(mockChain).toEqual([
      ["from", "parents"],
      ["select", "parent_tenant_balances(credit_balance)"],
      ["eq", "id", "parent-1"],
      ["eq", "parent_tenant_balances.tenant_id", "tA"],
      ["single"],
    ]);
  });
});
