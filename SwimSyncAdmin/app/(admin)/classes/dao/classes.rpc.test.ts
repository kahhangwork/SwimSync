import { describe, it, expect, vi, beforeEach } from "vitest";

const { supabase } = vi.hoisted(() => {
  const chain: Record<string, unknown> = {};
  for (const m of ["select", "insert", "update", "delete", "upsert", "eq", "is", "in"]) {
    chain[m] = vi.fn(() => chain);
  }
  return {
    supabase: {
      rpc: vi.fn(() => Promise.resolve({ data: null, error: null })),
      from: vi.fn(() => chain),
      chain,
    },
  };
});
vi.mock("@/lib/supabase", () => ({ supabase }));

import { endClassShadow } from "./classes.rpc";
import { COACH, LENGTH, PRICE } from "../domain/termSources";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("endClassShadow — END the assignment, never DELETE the row", () => {
  it("calls end_class_shadow with the args passed through, including a null p_effective_to, and touches no table", async () => {
    const args = { p_class_id: "c1", p_coach_id: "k1", p_effective_to: null };
    await endClassShadow(args);
    expect(supabase.rpc).toHaveBeenCalledTimes(1);
    expect(supabase.rpc).toHaveBeenCalledWith("end_class_shadow", args);
    const sent = (supabase.rpc.mock.calls[0] as unknown[])[1];
    expect(sent).toStrictEqual({ p_class_id: "c1", p_coach_id: "k1", p_effective_to: null });
    expect(supabase.from).not.toHaveBeenCalled();
    expect(supabase.chain.delete).not.toHaveBeenCalled();
  });
});

describe("a class's price, coach and length", () => {
  it("each go to their own function, with the value the screen was showing", async () => {
    await PRICE.save("c1", 35, "2026-12-05", 30, "2026-12-19");
    await COACH.save("c1", "k2", "2026-12-05", "k1", "2026-12-19");
    await LENGTH.save("c1", 45, "2026-12-05", 60, "2026-12-19");
    expect(supabase.rpc.mock.calls).toEqual([
      ["set_class_price", { p_class_id: "c1", p_price: 35, p_from: "2026-12-05", p_expected: 30, p_until: "2026-12-19" }],
      ["set_class_coach", { p_class_id: "c1", p_coach_id: "k2", p_from: "2026-12-05", p_expected: "k1", p_until: "2026-12-19" }],
      ["set_class_length", { p_class_id: "c1", p_minutes: 45, p_from: "2026-12-05", p_expected: 60, p_until: "2026-12-19" }],
    ]);
  });
});
