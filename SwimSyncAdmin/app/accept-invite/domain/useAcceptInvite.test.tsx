import { describe, it, expect, vi, afterEach } from "vitest";
import { renderHook } from "@testing-library/react";

const repo = vi.hoisted(() => ({
  unsubscribe: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  loadBusinessName: vi.fn(),
  signOut: vi.fn(),
  updatePassword: vi.fn(),
}));

vi.mock("../dao/acceptInvite.repo", () => ({
  getSession: repo.getSession,
  onAuthStateChange: repo.onAuthStateChange,
  loadBusinessName: repo.loadBusinessName,
  signOut: repo.signOut,
  updatePassword: repo.updatePassword,
}));
vi.mock("@/lib/supabase", () => {
  throw new Error("tripwire: reached the real supabase client");
});

import { useAcceptInvite } from "./useAcceptInvite";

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

describe("useAcceptInvite — unmount cleanup", () => {
  it("unmount clears the 3s settle timer, leaving no timer pending", () => {
    arm();
    const { unmount } = renderHook(() => useAcceptInvite());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("unmount unsubscribes the auth listener exactly once", () => {
    arm();
    const { unmount } = renderHook(() => useAcceptInvite());
    expect(repo.unsubscribe).not.toHaveBeenCalled();
    unmount();
    expect(repo.unsubscribe).toHaveBeenCalledTimes(1);
  });
});
