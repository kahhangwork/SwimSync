import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const { rpc } = vi.hoisted(() => ({ rpc: { setClassPrice: vi.fn() } }));
vi.mock("../dao/invoices.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useUnpriced test reached the real supabase client");
});

import { useUnpriced } from "./useUnpriced";

const TADPOLES = { class_id: "c1", class_title: "Tadpoles", day_of_week: "saturday", start_time: "09:00:00", coach_name: "Ann", first_session_date: "2026-12-05", lessons: 3 };
const SHARKS = { class_id: "c2", class_title: "Sharks", day_of_week: "saturday", start_time: "09:00:00", coach_name: "Ann", first_session_date: "2026-12-06", lessons: 1 };
const say = vi.fn();

async function save(price: string) {
  const h = renderHook(() => useUnpriced());
  act(() => {
    h.result.current.setUnpriced([TADPOLES, SHARKS]);
    h.result.current.setPrices(() => ({ c1: price }));
  });
  await act(() => h.result.current.savePrice(TADPOLES, say));
  return h.result.current;
}

beforeEach(() => {
  vi.clearAllMocks();
  rpc.setClassPrice.mockResolvedValue({ error: null });
});

describe("setting the price of a S$0 class from the Generate popup", () => {
  it("dates the price from the first unpriced lesson, and only while it is still S$0", async () => {
    const r = await save("32.5");
    expect(rpc.setClassPrice.mock.calls).toEqual([[{ p_class_id: "c1", p_price: 32.5, p_from: "2026-12-05", p_expected: 0 }]]);
    expect(r.unpriced).toEqual([SHARKS]);
    expect(r.saveError).toBeNull();
    expect(say.mock.calls).toEqual([["Tadpoles is S$32.50 a lesson from Sat, 5 Dec. Press Generate again."]]);
  });

  it.each([
    ["the database refuses", () => rpc.setClassPrice.mockResolvedValue({ error: { message: "someone has changed this price" } }), "someone has changed this price"],
    ["the save never arrives", () => rpc.setClassPrice.mockRejectedValue(new Error("offline")), "offline"],
  ])("keeps the class listed and says why when %s", async (_why, arrange, message) => {
    arrange();
    const r = await save("30");
    expect(r.saveError).toBe(message);
    expect(r.unpriced).toEqual([TADPOLES, SHARKS]);
    expect(r.saving).toBeNull();
    expect(say).not.toHaveBeenCalled();
  });

  it("says where the price stops when a later one is already set", async () => {
    rpc.setClassPrice.mockResolvedValue({ data: "2026-12-19", error: null });
    await save("30");
    expect(say.mock.calls).toEqual([["Tadpoles is S$30.00 a lesson from Sat, 5 Dec to Sat, 19 Dec. Press Generate again."]]);
  });

  it.each(["", "0"])("does not save %j as a price", async (text) => {
    await save(text);
    expect(rpc.setClassPrice).not.toHaveBeenCalled();
  });

  it("stays open while a save is on its way, and opens clean the next time", async () => {
    let refuse = (_: unknown) => {};
    rpc.setClassPrice.mockReturnValue(new Promise((resolve) => { refuse = resolve; }));
    const h = renderHook(() => useUnpriced());
    act(() => {
      h.result.current.setUnpriced([TADPOLES]);
      h.result.current.setPrices(() => ({ c1: "30" }));
    });
    let saved = Promise.resolve();
    await act(async () => { saved = h.result.current.savePrice(TADPOLES, say); });
    act(() => h.result.current.close());
    expect(h.result.current.unpriced).toEqual([TADPOLES]);
    await act(async () => { refuse({ error: { message: "refused" } }); await saved; });
    expect(h.result.current.saveError).toBe("refused");
    act(() => h.result.current.close());
    expect(h.result.current.unpriced).toEqual([]);
    act(() => h.result.current.setUnpriced([TADPOLES]));
    expect([h.result.current.saveError, h.result.current.prices]).toEqual([null, {}]);
  });
});
