import { describe, it, expect, vi, afterEach } from "vitest";
import { act, renderHook } from "@testing-library/react";

const repo = vi.hoisted(() => ({
  unsubscribe: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  signOut: vi.fn(),
  updatePassword: vi.fn(),
  readTwoStep: vi.fn(),
}));

vi.mock("@/lib/twoStep.auth", () => ({ readTwoStep: repo.readTwoStep }));

vi.mock("../dao/resetPassword.repo", () => ({
  getSession: repo.getSession,
  onAuthStateChange: repo.onAuthStateChange,
  signOut: repo.signOut,
  updatePassword: repo.updatePassword,
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useResetPassword } from "./useResetPassword";

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

function arm() {
  vi.useFakeTimers();
  repo.getSession.mockReturnValue(new Promise(() => {}));
  repo.onAuthStateChange.mockReturnValue({
    data: { subscription: { unsubscribe: repo.unsubscribe } },
  });
}

describe("useResetPassword — unmount cleanup", () => {
  it("unmount clears the 3s settle timer, leaving no timer pending", () => {
    arm();
    const { unmount } = renderHook(() => useResetPassword());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("unmount unsubscribes the auth listener exactly once", () => {
    arm();
    const { unmount } = renderHook(() => useResetPassword());
    expect(repo.unsubscribe).not.toHaveBeenCalled();
    unmount();
    expect(repo.unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe("useResetPassword — an admin with an authenticator", () => {
  async function open(answer: { value: string | null; error: string | null }) {
    vi.useFakeTimers();
    repo.getSession.mockResolvedValue({ data: { session: { user: { email: "a@b.sg" } } } });
    repo.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: repo.unsubscribe } } });
    repo.readTwoStep.mockResolvedValue(answer);
    const { result } = renderHook(() => useResetPassword());
    await act(() => vi.runAllTimersAsync());
    return result;
  }

  it("asks for the code before the new password", async () => {
    const result = await open({ value: "needs_code", error: null });
    expect(result.current.status).toBe("code");
    act(() => result.current.codeDone());
    expect(result.current.status).toBe("valid");
  });

  it("goes straight to the new password without one", async () => {
    expect((await open({ value: "ok", error: null })).current.status).toBe("valid");
  });

  it("asks for the code when saving is refused for the lack of one", async () => {
    const result = await open({ value: null, error: "We couldn't check that." });
    expect(result.current.status).toBe("valid");
    act(() => {
      result.current.setPassword("password456");
      result.current.setConfirm("password456");
    });
    repo.updatePassword.mockResolvedValue({ error: { code: "insufficient_aal", message: "AAL2 session is required" } });
    await act(() => result.current.handleReset({ preventDefault() {} } as React.FormEvent));
    expect(result.current.status).toBe("code");
    expect(repo.signOut).not.toHaveBeenCalled();
  });
});
