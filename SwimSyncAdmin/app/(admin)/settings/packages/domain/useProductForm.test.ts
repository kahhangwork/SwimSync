import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: { insertProduct: vi.fn() },
  rpc: { myTenantId: vi.fn() },
}));

vi.mock("@/app/(admin)/packages/dao/packages.repo", () => repo);
vi.mock("@/app/(admin)/packages/dao/packages.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useProductForm test reached the real supabase client");
});

import { useProductForm } from "./useProductForm";
import { NO_TENANT_MESSAGE } from "@/lib/noTenant";

const shared = { setBusy: vi.fn(), reload: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  rpc.myTenantId.mockResolvedValue(null);
  repo.insertProduct.mockResolvedValue({ error: { code: "23502", message: "null tenant_id" } });
});

describe("useProductForm with no business", () => {
  it("creating a package sends nothing and says the account has no business", async () => {
    const { result } = renderHook(() => useProductForm(shared));
    act(() => result.current.openProductModal());
    act(() => {
      result.current.setPName("10-pack");
      result.current.setPLessons("10");
      result.current.setPRate("35");
    });
    await act(async () => {
      await result.current.saveProduct();
    });
    expect(repo.insertProduct).not.toHaveBeenCalled();
    expect(result.current.formError).toBe(NO_TENANT_MESSAGE);
    expect(shared.setBusy).toHaveBeenLastCalledWith(false);
    expect(result.current.productModal).toBe(true);
  });
});

describe("a package with no end date", () => {
  const fill = async (noEnd: boolean, weeks: string) => {
    rpc.myTenantId.mockResolvedValue("t1");
    repo.insertProduct.mockResolvedValue({ error: null });
    const { result } = renderHook(() => useProductForm(shared));
    act(() => result.current.openProductModal());
    act(() => {
      result.current.setPName("10-pack");
      result.current.setPLessons("10");
      result.current.setPRate("35");
      result.current.setPWeeks(weeks);
      result.current.setPNoEnd(noEnd);
    });
    await act(async () => { await result.current.saveProduct(); });
    return result.current;
  };

  it("is saved as such, and the weeks box no longer matters", async () => {
    await fill(true, "");
    expect(repo.insertProduct).toHaveBeenCalledWith(expect.objectContaining({ no_expiry: true, validity_weeks: 12 }));
  });

  it("otherwise the weeks are saved, and must be a whole number", async () => {
    await fill(false, "8");
    expect(repo.insertProduct).toHaveBeenCalledWith(expect.objectContaining({ no_expiry: false, validity_weeks: 8 }));
    repo.insertProduct.mockClear();
    expect((await fill(false, "")).formError).toBe("Validity must be a whole number of weeks.");
    expect(repo.insertProduct).not.toHaveBeenCalled();
  });
});
