import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const { api } = vi.hoisted(() => ({ api: { postAs: vi.fn() } }));

vi.mock("../dao/platform.api", () => api);
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: useSuspend test reached the real supabase client");
});

import { useSuspend } from "./useSuspend";

const TARGET = { tenantId: "t1", tenantName: "Alpha Swim", suspended: false };

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useSuspend toggleSuspend", () => {
  it("a 500 keeps the modal open on its business with the retry message, and reports no success", async () => {
    api.postAs.mockResolvedValue({
      res: { ok: false, status: 500 },
      json: { error: "Ban missed for coach@alpha.test — press again." },
    });
    const setMessage = vi.fn();
    const load = vi.fn();
    const { result } = renderHook(() => useSuspend(setMessage, load));
    act(() => result.current.setSuspendModal(TARGET));
    await act(async () => {
      await result.current.toggleSuspend();
    });
    expect(result.current.suspendModal).toEqual(TARGET);
    expect(result.current.suspendError).toBe("Ban missed for coach@alpha.test — press again.");
    expect(result.current.suspendBusy).toBe(false);
    expect(setMessage).not.toHaveBeenCalled();
    expect(load).not.toHaveBeenCalled();
  });

  it("a success closes the modal and reloads", async () => {
    api.postAs.mockResolvedValue({ res: { ok: true, status: 200 }, json: {} });
    const setMessage = vi.fn();
    const load = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useSuspend(setMessage, load));
    act(() => result.current.setSuspendModal(TARGET));
    await act(async () => {
      await result.current.toggleSuspend();
    });
    expect(api.postAs).toHaveBeenCalledWith("/api/suspend-tenant", { tenantId: "t1" });
    expect(result.current.suspendModal).toBeNull();
    expect(load).toHaveBeenCalled();
  });
});
