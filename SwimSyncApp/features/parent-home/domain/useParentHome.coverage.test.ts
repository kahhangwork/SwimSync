import { renderHook, act, waitFor } from "@testing-library/react-native";
import { useParentHome } from "./useParentHome";

const PARENT = {
  id: "parent-1",
  parent_students: [],
  parent_tenant_balances: [{ credit_balance: "12.50" }],
};

const mockCoverage = jest.fn();
const mockOpenClaims = jest.fn();
jest.mock("../dao/parentHome.repo", () => ({
  fetchParentHome: async () => ({ data: PARENT, error: null }),
  fetchUpcomingTrials: async () => ({ data: [], error: null }),
  fetchUpcomingMakeups: async () => ({ data: [], error: null }),
  fetchOutstandingInvoices: async () => ({ data: [{ net_amount: "40.00" }], error: null }),
  fetchOpenClaims: (...a: unknown[]) => mockOpenClaims(...a),
}));
jest.mock("../dao/parentHome.rpc", () => ({
  fetchPackageCoverage: (...a: unknown[]) => mockCoverage(...a),
  dismissStudentClaim: async () => ({ data: null, error: null }),
}));
jest.mock("@/store/useAppStore", () => {
  const store = { session: { id: "profile-1" }, showToast: () => {} };
  return { useAppStore: (sel: any) => sel(store) };
});
jest.mock("@/lib/supabase", () => {
  throw new Error("test reached the real database client — mock the dao seam");
});

beforeEach(() => {
  mockCoverage.mockReset();
  mockOpenClaims.mockReset();
  mockOpenClaims.mockResolvedValue({ data: [], error: null });
});

describe("useParentHome — the coverage RPC is fire-and-forget", () => {
  it("a coverage RPC that never answers still loads the home", async () => {
    mockCoverage.mockReturnValue(new Promise(() => {}));
    const hook = renderHook(() => useParentHome());
    act(() => {
      void hook.result.current.loadData();
    });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(hook.result.current.creditBalance).toEqual(12.5);
    expect(hook.result.current.totalOutstanding).toEqual(40);
    expect(mockOpenClaims).toHaveBeenCalledWith("parent-1");
    expect(hook.result.current.covMap.size).toBe(0);
  });

  it("a failed coverage RPC loads the home with no badges", async () => {
    mockCoverage.mockResolvedValue({ data: null, error: { message: "42501" } });
    const hook = renderHook(() => useParentHome());
    await act(async () => {
      await hook.result.current.loadData();
    });
    await waitFor(() => expect(hook.result.current.loading).toBe(false));
    expect(hook.result.current.creditBalance).toEqual(12.5);
    expect(hook.result.current.covMap.size).toBe(0);
  });
});
