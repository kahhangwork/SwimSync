import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";


const { repo, rpc } = vi.hoisted(() => ({
  repo: {
    myTenantId: vi.fn(), loadSettings: vi.fn(), loadMemberships: vi.fn(),
    loadReferrals: vi.fn(), loadRewards: vi.fn(), saveSettings: vi.fn(),
  },
  rpc: { voidReferral: vi.fn(), voidReferralReward: vi.fn(), grantReferralReward: vi.fn(), setReferralCodeDisabled: vi.fn() },
}));
vi.mock("../dao/referrals.repo", () => repo);
vi.mock("../dao/referrals.rpc", () => rpc);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useReferrals test reached the real supabase client");
});

import { useReferrals } from "./useReferrals";

let promptSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  Object.values(repo).forEach((f) => f.mockReset());
  Object.values(rpc).forEach((f) => f.mockReset());
  repo.myTenantId.mockResolvedValue("t1");
  repo.loadSettings.mockResolvedValue({ data: { referral_enabled: true }, error: null });
  repo.loadMemberships.mockResolvedValue({ data: [], error: null });
  repo.loadReferrals.mockResolvedValue({ data: [], error: null });
  repo.loadRewards.mockResolvedValue({ data: [], error: null });
  rpc.voidReferral.mockResolvedValue({ error: null });
  promptSpy = vi.spyOn(window, "prompt").mockImplementation(() => {
    throw new Error("unstubbed window.prompt");
  });
});
afterEach(() => promptSpy.mockRestore());

async function mounted() {
  const h = renderHook(() => useReferrals());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  return h;
}

describe("useReferrals.voidReferral", () => {
  it("cancelling the prompt sends nothing", async () => {
    const h = await mounted();
    promptSpy.mockReturnValue(null);
    await act(() => h.result.current.voidReferral("r1"));
    expect(rpc.voidReferral).not.toHaveBeenCalled();
  });

  it("sends the referral id and the trimmed reason, then reloads", async () => {
    const h = await mounted();
    promptSpy.mockReturnValue("  Existing customer  ");
    const loadsBefore = repo.loadReferrals.mock.calls.length;
    await act(() => h.result.current.voidReferral("r1"));
    expect(rpc.voidReferral).toHaveBeenCalledWith({ p_referral_id: "r1", p_reason: "Existing customer" });
    await waitFor(() => expect(repo.loadReferrals.mock.calls.length).toBe(loadsBefore + 1));
  });

  it("a refusal is shown, not reloaded away", async () => {
    const h = await mounted();
    promptSpy.mockReturnValue("x");
    rpc.voidReferral.mockResolvedValue({
      error: { message: "This reward is on a package the family has already paid — it cannot be voided." },
    });
    const loadsBefore = repo.loadReferrals.mock.calls.length;
    await act(() => h.result.current.voidReferral("r1"));
    expect(h.result.current.error).toBe("This reward is on a package the family has already paid — it cannot be voided.");
    expect(repo.loadReferrals.mock.calls.length).toBe(loadsBefore);
  });
});
