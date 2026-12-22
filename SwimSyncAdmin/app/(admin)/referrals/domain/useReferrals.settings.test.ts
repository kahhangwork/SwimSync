import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const reads = vi.hoisted(() => [] as { table: string; columns: string }[]);
vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
    from: (table: string) => {
      const chain = {
        select(columns: string) { reads.push({ table, columns }); return chain; },
        eq: () => chain,
        order: () => chain,
        range: async () => ({ data: [], count: 0, error: null }),
        single: async () => ({ data: { tenant_id: "t1" }, error: null }),
      };
      return chain;
    },
  },
}));

import { useReferrals } from "./useReferrals";

it("reads the families, referrals and rewards, and never the programme settings", async () => {
  const { result } = renderHook(() => useReferrals());
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadFailed).toBe(false);
  expect([...new Set(reads.map((r) => r.table))].sort()).toEqual(["parent_tenants", "profiles", "referral_rewards", "referrals"]);
  expect(reads.map((r) => r.columns).join(" ")).not.toMatch(/referral_enabled|referral_discount|referral_reward_expiry_days/);
});
