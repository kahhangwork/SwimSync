import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { renderHook, act } from "@testing-library/react";

const { createPackageOffer, fetchPreviewPrice } = vi.hoisted(() => ({
  fetchPreviewPrice: vi.fn(async (_parent: string, _product: string): Promise<unknown> => null),
  createPackageOffer: vi.fn(async (args: { p_parent_id: string }): Promise<{ data: string | null; error: { message: string } | null }> => ({
    data: `offer-${args.p_parent_id}`,
    error: null,
  })),
}));
const more = vi.hoisted(() => ({ rows: null as unknown }));
const candidate = (parent_id: string, parent_name: string) => ({
  parent_id, parent_name, parent_phone: null, children: null, original_product_id: "x", has_open_offer: false, student_id: null,
});
vi.mock("../dao/packages.rpc", () => ({
  createPackageOffer,
  renewalCandidates: async () => more.rows ?? ({ data: [candidate("A", "Ana Tan"), candidate("B", "Ben Lim"), candidate("C", "Cy Ong")], error: null }),
  fetchSuggestedStart: async () => "2026-12-20",
  fetchPreviewPrice,
  invokePackageEmail: async () => ({}),
}));
vi.mock("../dao/packages.repo", () => ({ loadOfferRow: async () => ({ data: null }) }));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useGenerateOffers } from "./useGenerateOffers";
import { candidateKey } from "./singleChild";
import type { Product } from "../types";

const product = { id: "x", name: "x", single_child: false, is_active: true } as Product;
const setQueue = vi.fn();

async function generate() {
  const hook = renderHook(() => {
    const [error, setError] = useState<string | null>(null);
    const reload = async () => {
      setError(null);
      await Promise.resolve();
      setError(null);
    };
    return { error, gen: useGenerateOffers({ activeProducts: [product], businessName: "Biz", setQueue, setError, reload }) };
  });
  await act(async () => { await hook.result.current.gen.openGenerateAll(); });
  await act(async () => { await hook.result.current.gen.confirmGenerateAll(); });
  return hook.result.current;
}
const queued = () => setQueue.mock.lastCall![0].map((r: { parentName: string }) => r.parentName);

beforeEach(() => vi.clearAllMocks());

describe("Generate renewal offers: a family whose offer failed is named", () => {
  it("names each failed family with its reason, and still queues the rest", async () => {
    createPackageOffer.mockImplementation(async ({ p_parent_id }) => {
      if (p_parent_id === "B") return { data: null, error: { message: "That package is no longer sold." } };
      if (p_parent_id === "C") throw new Error("Failed to fetch");
      return { data: "offer-A", error: null };
    });
    const { error, gen } = await generate();
    expect(createPackageOffer).toHaveBeenCalledTimes(3);
    expect(queued()).toEqual(["Ana Tan"]);
    expect(error).toContain("2 of 3 offers could not be created");
    expect(error).toContain("Ben Lim (That package is no longer sold.)");
    expect(error).toContain("Cy Ong (Failed to fetch)");
    expect([gen.genBusy, gen.genModal]).toEqual([false, false]);
  });

  it("says nothing when every offer is created", async () => {
    createPackageOffer.mockImplementation(async () => ({ data: "ok", error: null }));
    const { error } = await generate();
    expect(queued()).toEqual(["Ana Tan", "Ben Lim", "Cy Ong"]);
    expect(error).toBeNull();
  });
});

it("a late price for the previous product is ignored", async () => {
  const { result } = renderHook(() =>
    useGenerateOffers({ activeProducts: [product], businessName: "Biz", setQueue, setError: () => {}, reload: async () => {} })
  );
  await act(async () => { await result.current.openGenerateAll(); });
  const answers: Record<string, (v: unknown) => void> = {};
  fetchPreviewPrice.mockImplementation((_parent, id) => new Promise((r) => { answers[id] = r; }));
  const key = candidateKey(result.current.candidates[0]);
  act(() => result.current.changeCandidateProduct(key, "y"));
  act(() => result.current.changeCandidateProduct(key, "z"));
  await act(async () => answers.z({ total: 200, discount: 0, payable: 200 }));
  await act(async () => answers.y({ total: 100, discount: 0, payable: 100 }));
  expect(result.current.candidates[0]).toMatchObject({ chosenProduct: "z", previewPayable: 200 });
  expect(result.current.candidates[1].chosenProduct).toBe("x");
});

it("a renewal for a package that is not on sale starts with nothing chosen", async () => {
  fetchPreviewPrice.mockResolvedValue(null);
  more.rows = {
    data: ["gone", "x"].map((id) => ({ parent_id: id, parent_name: id, suggested_product_id: id, original_product_id: id, has_open_offer: false })), error: null,
  };
  const { result } = renderHook(() =>
    useGenerateOffers({ activeProducts: [product], businessName: "Biz", setQueue, setError: () => {}, reload: async () => {} }));
  await act(async () => { await result.current.openGenerateAll(); });
  expect(result.current.candidates.map((c) => [c.parent_id, c.chosenProduct, c.include])).toEqual([["gone", "", false], ["x", "x", true]]);
  more.rows = null;
});
