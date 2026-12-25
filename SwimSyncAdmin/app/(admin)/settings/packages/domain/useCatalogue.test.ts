import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { Product } from "@/app/(admin)/packages/types";

const { repo, loadAllProducts } = vi.hoisted(() => ({
  repo: { loadCategories: vi.fn(), loadTenantSettings: vi.fn(), updateProductActive: vi.fn(), updateProductSingleChild: vi.fn() },
  loadAllProducts: vi.fn(),
}));
vi.mock("@/app/(admin)/packages/dao/packages.repo", () => repo);
vi.mock("@/app/(admin)/packages/dao/productPage.rpc", () => ({ loadAllProducts }));
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: async () => ({ data: null, error: null }) }));

import { useCatalogue } from "./useCatalogue";

const product = { id: "p", name: "Twin", is_active: true } as Product;

beforeEach(() => {
  vi.clearAllMocks();
  loadAllProducts.mockResolvedValue([product]);
  repo.loadCategories.mockResolvedValue({ data: [], error: null });
  repo.loadTenantSettings.mockResolvedValue({ data: { referral_enabled: false, referral_discount_type: null, referral_discount_value: null }, error: null });
  repo.updateProductActive.mockResolvedValue({ error: null });
  repo.updateProductSingleChild.mockResolvedValue({ error: null });
});

async function open() {
  const view = renderHook(() => useCatalogue("t1"));
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view.result;
}

it.each([
  ["setProductActive", "updateProductActive"],
  ["setProductSingleChild", "updateProductSingleChild"],
] as const)("%s reloads when saved, and keeps a failure visible", async (action, write) => {
  const result = await open();
  await act(async () => { await result.current[action](product, true); });
  expect(repo[write]).toHaveBeenCalledWith("p", true);
  expect(result.current.refreshVersion).toBe(1);
  expect(loadAllProducts).toHaveBeenCalledTimes(2);
  repo[write].mockResolvedValueOnce({ error: { message: "denied" } });
  await act(async () => { await result.current[action](product, false); });
  expect(result.current.error).toBe("Could not update that package.");
  expect(result.current.busy).toBe(false);
  expect(result.current.refreshVersion).toBe(1);
});

it("drops the packages when the catalogue fails to load, and recovers", async () => {
  const result = await open();
  loadAllProducts.mockRejectedValueOnce(new Error("offline"));
  await act(async () => { await result.current.load(); });
  expect([result.current.catalogueFailed, result.current.products]).toEqual([true, []]);
  await act(async () => { await result.current.load(); });
  expect([result.current.catalogueFailed, result.current.products]).toEqual([false, [product]]);
});

it.each([
  ["class types", () => repo.loadCategories.mockRejectedValueOnce(new Error("offline"))],
  ["referral discount", () => repo.loadTenantSettings.mockResolvedValueOnce({ data: null, error: { message: "denied" } })],
])("says when the %s did not load, without losing the packages", async (_what, fail) => {
  fail();
  const result = await open();
  expect([result.current.choicesFailed, result.current.products]).toEqual([true, [product]]);
  await act(async () => { await result.current.load(); });
  expect(result.current.choicesFailed).toBe(false);
});
