import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ readTwoStep: vi.fn(), hasSession: vi.fn(), signOut: vi.fn() }));
vi.mock("@/lib/twoStep.auth", () => ({ readTwoStep: h.readTwoStep }));
vi.mock("../dao/twoStep.repo", () => ({ hasSession: h.hasSession, signOut: h.signOut }));

import { useTwoStep } from "./useTwoStep";

beforeEach(() => {
  vi.resetAllMocks();
  h.hasSession.mockResolvedValue(true);
  h.readTwoStep.mockResolvedValue({ value: "needs_code", error: null });
});

async function open() {
  const go = vi.fn();
  const { result } = renderHook(() => useTwoStep(go));
  await act(async () => {});
  return { go, result };
}

it("a failed sign-out says so and stays, because this browser is still signed in", async () => {
  const { go, result } = await open();
  h.signOut.mockResolvedValue({ error: { status: 0 } });
  await act(() => result.current.leave());
  expect(go).not.toHaveBeenCalled();
  expect(result.current.problem).toBe("You're still signed in. Check your connection, then sign out again.");
});

it("a sign-out that worked opens the login page", async () => {
  const { go, result } = await open();
  h.signOut.mockResolvedValue({ error: null });
  await act(() => result.current.leave());
  expect(go).toHaveBeenCalledWith("/login");
});

it("nobody signed in goes to the login page", async () => {
  h.hasSession.mockResolvedValue(false);
  expect((await open()).go).toHaveBeenCalledWith("/login");
});
