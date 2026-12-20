import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { usePackageList } from "./usePackageList";
import type { Product } from "../types";

const pendingRequests = vi.hoisted(() => vi.fn());
vi.mock("../dao/purchasePage.rpc", () => ({ loadAllPending: pendingRequests }));
const catalogue = vi.hoisted(() => vi.fn());
vi.mock("../dao/productPage.rpc", () => ({ loadAllProducts: catalogue }));
vi.mock("../dao/packages.rpc", () => ({ myTenantId: async () => null }));
vi.mock("../dao/packages.repo", () => {
  const empty = async () => ({ data: [] });
  const denied = async () => ({ error: { message: "denied" } });
  return {
    loadCategories: empty, loadParentOptions: empty, loadChildren: empty,
    updateProductActive: denied, updateProductSingleChild: denied,
  };
});

const product: Product = {
  id: "p", name: "Twin", category_id: null, category_name: null, lesson_count: 10,
  validity_weeks: 12, rate_per_lesson: 10, single_child: false, is_active: true, holder_count: 0,
};

beforeEach(() => {
  catalogue.mockReset().mockResolvedValue([product]);
  pendingRequests.mockReset().mockResolvedValue([]);
});

it("blocks sales on incomplete pending data until a successful reload", async () => {
  const requests = [{ id: "offer", status: "pending" }];
  pendingRequests.mockResolvedValue(requests);
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.pending).toEqual(requests));
  expect(result.current.pendingFailed).toBe(false);

  pendingRequests.mockRejectedValueOnce(new Error("access revoked"));
  await act(async () => { await result.current.load(); });
  expect(result.current.pendingFailed).toBe(true);
  expect(result.current.pending).toEqual([]);
  expect(result.current.loading).toBe(false);

  await act(async () => { await result.current.load(); });
  expect(result.current.pendingFailed).toBe(false);
  expect(result.current.pending).toEqual(requests);
});

it.each(["setProductActive", "setProductSingleChild"] as const)("keeps %s failures visible", async action => {
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.loading).toBe(false));
  await act(async () => { await result.current[action](product, action === "setProductSingleChild"); });
  expect(result.current.error).toMatch(/could not update/i);
  expect(result.current.busy).toBe(false);
});

it("surfaces failure to complete the catalogue and discards outdated picker data", async () => {
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.activeProducts).toEqual([product]));
  catalogue.mockRejectedValueOnce(new Error("offline"));
  await act(async () => { await result.current.load(); });
  expect(result.current.error).toMatch(/catalogue/i);
  expect(result.current.activeProducts).toEqual([]);
  expect(result.current.loading).toBe(false);
});

it("ignores the older catalogue when refreshes overlap", async () => {
  let finish!: (rows: Product[]) => void;
  catalogue.mockReturnValueOnce(new Promise<Product[]>(resolve => { finish = resolve; }));
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(catalogue).toHaveBeenCalledOnce());
  await act(async () => { await result.current.load(); });
  await act(async () => { finish([]); });
  expect(result.current.activeProducts).toEqual([product]);
});
