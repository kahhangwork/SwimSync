import { describe, it, expect, vi, beforeEach } from "vitest";
import { useState } from "react";
import { renderHook, act } from "@testing-library/react";

const { createPackageOffer } = vi.hoisted(() => ({
  createPackageOffer: vi.fn(async (args: { p_parent_id: string }): Promise<{ data: string | null; error: { message: string } | null }> => ({
    data: `offer-${args.p_parent_id}`,
    error: null,
  })),
}));
const candidate = (parent_id: string, parent_name: string) => ({
  parent_id, parent_name, parent_phone: null, children: null, original_product_id: "x", has_open_offer: false, student_id: null,
});
vi.mock("../dao/packages.rpc", () => ({
  createPackageOffer,
  renewalCandidates: async () => ({ data: [candidate("A", "Ana Tan"), candidate("B", "Ben Lim"), candidate("C", "Cy Ong")], error: null }),
  fetchSuggestedStart: async () => "2026-12-20",
  fetchPreviewPrice: async () => null,
  invokePackageEmail: async () => ({}),
}));
vi.mock("../dao/packages.repo", () => ({ loadOfferRow: async () => ({ data: null }) }));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useGenerateOffers } from "./useGenerateOffers";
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
