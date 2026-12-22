import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { usePackageList } from "./usePackageList";
import type { Product } from "../types";

let pendingRequests: Mock;
vi.mock("../dao/purchasePage.rpc", () => ({ get loadAllPending() { return pendingRequests; } }));
let catalogue: Mock;
vi.mock("../dao/productPage.rpc", () => ({ get loadAllProducts() { return catalogue; } }));
const { getTenant, settings, categories } = vi.hoisted(() => ({ getTenant: vi.fn(), settings: vi.fn(), categories: vi.fn() }));
vi.mock("../dao/packages.rpc", () => ({ myTenantId: () => getTenant() }));
vi.mock("../dao/packages.repo", () => {
  const empty = async () => ({ data: [] });
  const denied = async () => ({ error: { message: "denied" } });
  return {
    loadTenantSettings: () => settings(),
    loadCategories: () => categories(), loadParentOptions: empty, loadChildren: empty,
    updateProductActive: denied, updateProductSingleChild: denied,
  };
});

const product: Product = {
  id: "p", name: "Twin", category_id: null, category_name: null, lesson_count: 10,
  validity_weeks: 12, no_expiry: false, rate_per_lesson: 10, single_child: false, is_active: true, holder_count: 0,
};

beforeEach(() => {
  getTenant.mockResolvedValue(null);
  settings.mockResolvedValue({ data: { default_package_product_id: "p" } });
  categories.mockResolvedValue({ data: [] });
  catalogue = vi.fn().mockResolvedValue([product]);
  pendingRequests = vi.fn().mockResolvedValue([]);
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

it("does not claim to know default settings without the business", async () => {
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.defaultsFailed).toBe(true);
});

it("shows the real default after a successful settings and catalogue read", async () => {
  getTenant.mockResolvedValue("tenant");
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.defaultsFailed).toBe(false);
  expect(result.current.tenantDefaultProduct).toBe("p");
  expect(result.current.activeProducts).toEqual([product]);
});

it("keeps the last confirmed fallback until a delayed failed refresh is published", async () => {
  getTenant.mockResolvedValue("tenant");
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.tenantDefaultProduct).toBe("p"));
  let finish!: (products: Product[]) => void;
  settings.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  catalogue.mockReturnValueOnce(new Promise<Product[]>(resolve => { finish = resolve; }));
  let request!: Promise<void>;
  await act(async () => { request = result.current.load(); });
  expect(result.current.loading).toBe(true);
  expect(result.current.defaultsFailed).toBe(false);
  expect(result.current.tenantDefaultProduct).toBe("p");
  await act(async () => { finish([product]); await request; });
  expect(result.current.defaultsFailed).toBe(true);
  expect(result.current.loading).toBe(false);
});

it("isolates a rejected category read and allows recovery", async () => {
  getTenant.mockResolvedValue("tenant");
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.loading).toBe(false));
  categories.mockRejectedValueOnce(new Error("offline"));
  await act(async () => { await result.current.load(); });
  expect(result.current.categoriesFailed).toBe(true);
  expect(result.current.tenantDefaultProduct).toBe("p");
  expect(result.current.loading).toBe(false);
  await act(async () => { await result.current.load(); });
  expect(result.current.categoriesFailed).toBe(false);
});
