import { renderHook, act, waitFor } from "@testing-library/react-native";
import {
  db,
  resetHarness,
  argsOf,
  when,
  outstandingRows,
  balancesRecord,
} from "../testing/profileHarness";
import { useChildProfile } from "./useChildProfile";

jest.mock("../dao/childProfile.repo", () => require("../testing/profileHarness").repoMock);
jest.mock("../dao/childProfile.rpc", () => require("../testing/profileHarness").rpcMock);
jest.mock("expo-router", () => ({ useLocalSearchParams: () => ({ id: "kid-A" }) }));
jest.mock("@/lib/supabase", () => require("../testing/profileHarness").supabaseTripwire);

function twoBusinesses() {
  db.invoices = [
    { parent_id: "parent-1", tenant_id: "tA", net_amount: "40.00" },
    { parent_id: "parent-1", tenant_id: "tB", net_amount: "75.00" },
  ];
  db.balances = [
    { parent_id: "parent-1", tenant_id: "tA", credit_balance: "12.50" },
    { parent_id: "parent-1", tenant_id: "tB", credit_balance: "30.00" },
  ];
}

async function load() {
  const hook = renderHook(() => useChildProfile());
  await act(async () => {
    await hook.result.current.loadChild();
  });
  await waitFor(() => {
    expect(hook.result.current.loading).toBe(false);
    expect(hook.result.current.coverage?.coverage).toBe("ad_hoc");
  });
  return hook.result;
}

beforeEach(() => resetHarness());

describe("profileHarness money fakes (so a red comes from the missing argument)", () => {
  it("no tenant → every business's rows; a tenant → only that business's", () => {
    twoBusinesses();
    expect(outstandingRows("parent-1")).toEqual([{ net_amount: "40.00" }, { net_amount: "75.00" }]);
    expect(outstandingRows("parent-1", "tA")).toEqual([{ net_amount: "40.00" }]);
    expect(balancesRecord("parent-1")).toEqual({
      parent_tenant_balances: [{ credit_balance: "12.50" }, { credit_balance: "30.00" }],
    });
    expect(balancesRecord("parent-1", "tA")).toEqual({
      parent_tenant_balances: [{ credit_balance: "12.50" }],
    });
  });
});

describe("useChildProfile — balances are the child's business's (D5)", () => {
  it("outstanding and credit are the child's business's figures only", async () => {
    twoBusinesses();
    const result = await load();
    expect(result.current.child?.outstanding_amount).toEqual(40);
    expect(result.current.child?.credit_balance).toEqual(12.5);
  });

  it("the money reads are scoped to the child's tenant", async () => {
    twoBusinesses();
    await load();
    expect(argsOf("fetchOutstandingInvoices")).toEqual([["parent-1", "tA"]]);
    expect(argsOf("fetchParentBalances")).toEqual([["parent-1", "tA"]]);
  });

  it("no balance row at the child's business → credit is exactly 0, not B's credit", async () => {
    db.balances = [{ parent_id: "parent-1", tenant_id: "tB", credit_balance: "30.00" }];
    const result = await load();
    expect(result.current.child?.credit_balance).toEqual(0);
  });

  it("a sibling's outstanding invoice at the SAME business counts (family at this business)", async () => {
    db.invoices = [
      { parent_id: "parent-1", tenant_id: "tA", net_amount: "40.00" },
      { parent_id: "parent-1", tenant_id: "tA", net_amount: "22.25" },
      { parent_id: "parent-1", tenant_id: "tB", net_amount: "75.00" },
    ];
    const result = await load();
    expect(result.current.child?.outstanding_amount).toEqual(62.25);
  });
});

describe("useChildProfile — the load's other paths (plan 2.4)", () => {
  it("no parent link → 0 / 0 and no money read at all", async () => {
    twoBusinesses();
    when("fetchParentLink", async () => ({ data: null, error: null }));
    const result = await load();
    expect(result.current.child?.outstanding_amount).toEqual(0);
    expect(result.current.child?.credit_balance).toEqual(0);
    expect(argsOf("fetchOutstandingInvoices")).toEqual([]);
    expect(argsOf("fetchParentBalances")).toEqual([]);
  });

  it("string net_amounts are summed to an exact number", async () => {
    db.invoices = [
      { parent_id: "parent-1", tenant_id: "tA", net_amount: "12.25" },
      { parent_id: "parent-1", tenant_id: "tA", net_amount: "7.50" },
    ];
    const result = await load();
    expect(result.current.child?.outstanding_amount).toEqual(19.75);
  });

  it("student not found → child is null and loading ends", async () => {
    twoBusinesses();
    when("fetchStudentProfile", async () => ({ data: null, error: null }));
    const result = await load();
    expect(result.current.child).toBeNull();
    expect(result.current.loading).toBe(false);
    expect(argsOf("fetchParentLink")).toEqual([]);
  });
});
