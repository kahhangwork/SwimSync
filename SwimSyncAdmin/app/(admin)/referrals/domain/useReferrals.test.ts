import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import type { Membership } from "../types";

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

type Hook = ReturnType<typeof useReferrals>;

const membership = { membership_id: "m1", disabled_at: null } as unknown as Membership;

const writes: [string, () => ReturnType<typeof vi.fn>, (h: Hook) => Promise<void>][] = [
  ["saveSettings", () => repo.saveSettings, (h) => h.saveSettings()],
  ["toggleCode", () => rpc.setReferralCodeDisabled, (h) => h.toggleCode(membership)],
  ["grant", () => rpc.grantReferralReward, (h) => h.grant()],
  ["voidReward", () => rpc.voidReferralReward, (h) => h.voidReward("rw1")],
];

let promptSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  Object.values(repo).forEach((f) => f.mockReset());
  Object.values(rpc).forEach((f) => f.mockReset());
  repo.myTenantId.mockResolvedValue("t1");
  repo.loadSettings.mockResolvedValue({ data: { referral_enabled: true }, error: null });
  repo.loadMemberships.mockResolvedValue({ data: [], error: null });
  repo.loadReferrals.mockResolvedValue({ data: [], error: null });
  repo.loadRewards.mockResolvedValue({ data: [], error: null });
  repo.saveSettings.mockResolvedValue({ error: null });
  rpc.setReferralCodeDisabled.mockResolvedValue({ error: null });
  rpc.grantReferralReward.mockResolvedValue({ error: null });
  rpc.voidReferralReward.mockResolvedValue({ error: null });
  promptSpy = vi.spyOn(window, "prompt").mockReturnValue("because");
});
afterEach(() => promptSpy.mockRestore());

async function mounted() {
  const h = renderHook(() => useReferrals());
  await waitFor(() => expect(h.result.current.loading).toBe(false));
  act(() => h.result.current.setGrantParent("p1"));
  return h;
}

describe("useReferrals writes re-read from the server", () => {
  it.each(writes)("%s re-reads after a successful write", async (_name, write, run) => {
    const h = await mounted();
    const before = repo.loadReferrals.mock.calls.length;
    await act(() => run(h.result.current));
    expect(write()).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(repo.loadReferrals.mock.calls.length).toBe(before + 1));
    expect(h.result.current.error).toBeNull();
  });

  it.each(writes)("%s shows a refusal and does not re-read it away", async (_name, write, run) => {
    const h = await mounted();
    write().mockResolvedValue({ error: { message: "Refused by the server." } });
    const before = repo.loadReferrals.mock.calls.length;
    await act(() => run(h.result.current));
    expect(h.result.current.error).toBe("Refused by the server.");
    expect(repo.loadReferrals.mock.calls.length).toBe(before);
  });
});
