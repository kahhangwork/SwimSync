import { balancesRecord, db, outstandingRows, resetHarness } from "./profileHarness";

describe("profileHarness money fakes mirror PostgREST's tenant filter", () => {
  beforeEach(() => {
    resetHarness();
    db.invoices = [
      { parent_id: "parent-1", tenant_id: "tA", net_amount: "10.00" },
      { parent_id: "parent-1", tenant_id: "tB", net_amount: "20.00" },
      { parent_id: "parent-2", tenant_id: "tA", net_amount: "40.00" },
    ];
    db.balances = [
      { parent_id: "parent-1", tenant_id: "tA", credit_balance: "1.00" },
      { parent_id: "parent-1", tenant_id: "tB", credit_balance: "2.00" },
      { parent_id: "parent-2", tenant_id: "tA", credit_balance: "4.00" },
    ];
  });

  it("outstandingRows without a tenant returns every business's rows for the parent", () => {
    expect(outstandingRows("parent-1")).toEqual([{ net_amount: "10.00" }, { net_amount: "20.00" }]);
  });

  it("outstandingRows with a tenant returns only that business's rows", () => {
    expect(outstandingRows("parent-1", "tA")).toEqual([{ net_amount: "10.00" }]);
    expect(outstandingRows("parent-1", "tB")).toEqual([{ net_amount: "20.00" }]);
  });

  it("balancesRecord without a tenant embeds every business's balance for the parent", () => {
    expect(balancesRecord("parent-1")).toEqual({
      parent_tenant_balances: [{ credit_balance: "1.00" }, { credit_balance: "2.00" }],
    });
  });

  it("balancesRecord with a tenant embeds only that business's balance", () => {
    expect(balancesRecord("parent-1", "tB")).toEqual({
      parent_tenant_balances: [{ credit_balance: "2.00" }],
    });
  });
});
