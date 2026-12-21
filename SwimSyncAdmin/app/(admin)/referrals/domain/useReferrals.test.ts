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
  vi.resetAllMocks();
  repo.myTenantId.mockResolvedValue("t1");
  repo.loadSettings.mockResolvedValue({ data: { referral_enabled: true }, error: null });
  repo.loadMemberships.mockResolvedValue({ data: [{ id: "m1", parent_id: "p1", parents: null }], error: null });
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
    const writesBefore = write().mock.calls.length;
    const h = await mounted();
    const before = repo.loadReferrals.mock.calls.length;
    await act(() => run(h.result.current));
    expect(write().mock.calls.length - writesBefore).toBe(1);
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

it.each(["loadMemberships", "loadReferrals", "loadRewards", "loadSettings"] as const)("fails closed and retries a failed %s read", async name => {
  repo[name].mockResolvedValueOnce({ data: null, error: { message: "failed" } });
  const h = await mounted();
  expect(h.result.current.loadFailed).toBe(true);
  expect(h.result.current.error).toBeTruthy();
  await act(async () => { await h.result.current.retry(); });
  expect(h.result.current.loadFailed).toBe(false);
});

it("ignores an obsolete response after a newer refusal", async () => {
  let finish!: (v: unknown) => void;
  repo.loadRewards.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockRejectedValueOnce(new Error("offline"));
  const h = renderHook(() => useReferrals());
  await waitFor(() => expect(finish).toBeDefined());
  await act(async () => { await h.result.current.retry(); });
  await act(async () => { finish({ data: [], error: null }); });
  expect(h.result.current.loadFailed).toBe(true);
  expect(h.result.current.settings).toBeNull();
});

it("preserves an unsaved settings edit during a table refresh", async () => {
  const h = await mounted();
  act(() => h.result.current.setSettings({ ...h.result.current.settings!, referral_enabled: false }));
  await act(() => h.result.current.toggleCode(membership));
  expect(h.result.current.settings?.referral_enabled).toBe(false);
});

it("requires a fresh read after a lost grant result and clears the selected family", async () => {
  rpc.grantReferralReward.mockResolvedValueOnce({ status: 0, error: { message: "offline" } });
  const h = await mounted();
  await act(async () => { await h.result.current.grant(); });
  expect(h.result.current.loadFailed).toBe(true);
  expect(h.result.current.grantParent).toBe("");
  expect(h.result.current.error).toMatch(/check/i);
});

it("tells the admin when the grant succeeded but refreshing failed", async () => {
  const h = await mounted();
  repo.loadRewards.mockResolvedValueOnce({ error: { message: "failed" }, data: null });
  await act(async () => { await h.result.current.grant(); });
  expect(h.result.current.loadFailed).toBe(true);
  expect(h.result.current.error).toMatch(/succeeded/i);
});

it("does not show a previous refusal in a new grant dialog", async () => {
  const h = await mounted();
  rpc.voidReferralReward.mockResolvedValueOnce({ error: { message: "Already used" } });
  await act(async () => { await h.result.current.voidReward("rw1"); });
  expect(h.result.current.error).toBe("Already used");
  act(() => h.result.current.setGrantModal(true));
  expect(h.result.current.error).toBeNull();
});

it("keeps the loaded sections mounted and locked during a post-write refresh", async () => {
  const h = await mounted();
  let finish!: (value: unknown) => void;
  repo.loadRewards.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  let pending!: Promise<void>;
  await act(async () => { pending = h.result.current.toggleCode(membership); });
  expect(h.result.current.busy).toBe(true);
  expect(h.result.current.loading).toBe(false);
  await act(async () => { finish({ data: [], error: null }); await pending; });
  expect(h.result.current.busy).toBe(false);
});

it("clears a cancelled grant and refuses a family removed from a later read", async () => {
  const h = await mounted();
  act(() => { h.result.current.setGrantReason("Test"); h.result.current.setGrantModal(false); });
  expect(h.result.current.grantParent).toBe("");
  expect(h.result.current.grantReason).toBe("");
  repo.loadMemberships.mockResolvedValueOnce({ data: [{ id: "m2", parent_id: "p2", parents: null }], error: null });
  await act(async () => { await h.result.current.retry(); });
  act(() => { h.result.current.setGrantModal(true); h.result.current.setGrantParent("p1"); });
  await act(async () => { await h.result.current.grant(); });
  expect(rpc.grantReferralReward).not.toHaveBeenCalled();
  expect(h.result.current.grantParent).toBe("");
  expect(h.result.current.error).toMatch(/family/i);
});

it("removes a grant target when a refresh drops it from the open dialog", async () => {
  const h = await mounted();
  act(() => h.result.current.setGrantModal(true));
  expect(h.result.current.grantParent).toBe("p1");
  repo.loadMemberships.mockResolvedValueOnce({ data: [], error: null });
  await act(async () => { await h.result.current.retry(); });
  expect(h.result.current.grantParent).toBe("");
});
