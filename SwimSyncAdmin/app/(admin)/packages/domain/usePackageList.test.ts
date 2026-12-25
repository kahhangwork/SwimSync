import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { usePackageList } from "./usePackageList";
import type { Product } from "../types";

let pendingRequests: Mock;
vi.mock("../dao/purchasePage.rpc", () => ({ get loadAllPending() { return pendingRequests; } }));
let catalogue: Mock;
vi.mock("../dao/productPage.rpc", () => ({ get loadAllProducts() { return catalogue; } }));
const { getTenant, settings } = vi.hoisted(() => ({ getTenant: vi.fn(), settings: vi.fn() }));
vi.mock("../dao/packages.rpc", () => ({ myTenantId: () => getTenant() }));
vi.mock("../dao/packages.repo", () => {
  const empty = async () => ({ data: [] });
  return {
    loadTenantSettings: () => settings(),
    loadParentOptions: empty, loadChildren: empty,
  };
});

const terms = vi.hoisted(() => vi.fn());
vi.mock("@/lib/chargeTerms.repo", () => ({ readChargeTerms: terms }));

const product: Product = {
  id: "p", name: "Twin", category_id: null, category_name: null, lesson_count: 10,
  validity_weeks: 12, no_expiry: false, rate_per_lesson: 10, single_child: false, is_active: true, holder_count: 0,
};

beforeEach(() => {
  getTenant.mockResolvedValue(null);
  terms.mockResolvedValue({ data: null, error: null });
  settings.mockResolvedValue({ data: { display_name: "Bluefin" } });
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

it("reads the business name for renewal messages, and keeps it when a later read fails", async () => {
  getTenant.mockResolvedValue("tenant");
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.businessName).toBe("Bluefin"));
  settings.mockResolvedValueOnce({ data: null, error: { message: "offline" } });
  await act(async () => { await result.current.load(); });
  expect(result.current.businessName).toBe("Bluefin");
});

it.each([
  ["on", { data: { id: 2, enabled: true, notice_hours: 4 }, error: null }, ["p", "open"]],
  ["switched off again", { data: { id: 3, enabled: false, notice_hours: 4 }, error: null }, ["p"]],
  ["never on", { data: null, error: null }, ["p"]],
  ["unreadable", { data: null, error: { message: "offline" } }, ["p"]],
])("offers a package with no end date only while missed lessons are charged (%s)", async (state, reply, ids) => {
  getTenant.mockResolvedValue("tenant");
  terms.mockResolvedValue(reply);
  catalogue.mockResolvedValue([product, { ...product, id: "open", no_expiry: true }]);
  const { result } = renderHook(usePackageList);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.activeProducts.map((p) => p.id)).toEqual(ids);
  expect(result.current.charging).toBe(ids.length === 2);
  expect(result.current.error !== null).toBe(state === "unreadable");
  expect(result.current.products).toHaveLength(2);
});
