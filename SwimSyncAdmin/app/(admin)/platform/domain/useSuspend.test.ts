import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { api } = vi.hoisted(() => ({ api: { postAs: vi.fn() } }));

vi.mock("../dao/platform.api", () => api);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useSuspend test reached the real supabase client");
});

import { useSuspend } from "./useSuspend";

const TARGET = { tenantId: "t1", tenantName: "Alpha Swim", suspended: false };
const batch = (over = {}) => ({ success: true, suspended: true, total: 1, rows: [{ id: "c1", verified: true }], next: null, ...over });

async function toggle(answer: unknown, target = TARGET) {
  if (answer) api.postAs.mockResolvedValue(answer);
  else api.postAs.mockRejectedValue(new Error("no session"));
  const setMessage = vi.fn();
  const load = vi.fn(async () => {});
  const finish = vi.fn(async () => {});
  const { result } = renderHook(() => useSuspend(setMessage, load, finish));
  act(() => result.current.setSuspendModal(target));
  await act(() => result.current.toggleSuspend());
  return { result, setMessage, load, finish };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useSuspend toggleSuspend", () => {
  it("a failure keeps the dialog open with the reason, clears any earlier success and refreshes the business's status", async () => {
    const { result, setMessage, load, finish } = await toggle({ res: { ok: false }, json: { error: "Try again." } });
    expect(result.current.suspendModal).toEqual(TARGET);
    expect(result.current.suspendError).toBe("Try again.");
    expect(result.current.suspendBusy).toBe(false);
    expect(setMessage.mock.calls).toEqual([[null]]);
    expect(finish).not.toHaveBeenCalled();
    expect(load).toHaveBeenCalled();
  });

  it("a request that never got sent frees the dialog and shows an error", async () => {
    const { result } = await toggle(null);
    expect(result.current.suspendBusy).toBe(false);
    expect(result.current.suspendError).toBe("no session");
  });

  it("another business's dialog does not open with this one's error", async () => {
    const { result } = await toggle({ res: { ok: false }, json: { error: "Try again." } });
    act(() => result.current.setSuspendModal(null));
    act(() => result.current.setSuspendModal({ ...TARGET, tenantId: "t2" }));
    expect(result.current.suspendError).toBeNull();
  });

  it.each([
    ["suspend", TARGET, batch()],
    ["unsuspend", { ...TARGET, suspended: true }, batch({ suspended: false })],
  ])("%s hands the first batch on and claims nothing itself", async (route, target, json) => {
    const { result, setMessage, load, finish } = await toggle({ res: { ok: true }, json }, target);
    expect(api.postAs).toHaveBeenCalledWith(`/api/${route}-tenant`, { tenantId: "t1", batched: true });
    expect(result.current.suspendModal).toBeNull();
    expect(setMessage.mock.calls).toEqual([[null]]);
    expect(finish).toHaveBeenCalledWith({ tenantId: "t1", tenantName: "Alpha Swim" }, json);
    expect(load).toHaveBeenCalled();
  });

  it("a business changed back by someone else is not reported as done", async () => {
    const { setMessage, finish } = await toggle({ res: { ok: true }, json: batch({ suspended: false }) });
    expect(setMessage.mock.calls).toEqual([[null], [expect.stringContaining("Someone changed Alpha Swim")]]);
    expect(finish).not.toHaveBeenCalled();
  });
});
