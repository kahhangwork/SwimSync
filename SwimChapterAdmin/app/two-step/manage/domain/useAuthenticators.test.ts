import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  readTwoStep: vi.fn(),
  listAuthenticators: vi.fn(),
  needsBackup: vi.fn(),
  removeAuthenticator: vi.fn(),
}));
vi.mock("@/lib/twoStep.auth", () => h);
vi.mock("../../dao/twoStep.repo", () => ({ hasSession: async () => true }));

import { useAuthenticators } from "./useAuthenticators";

const found = (value: unknown) => ({ value, error: null });
const have = (...ids: string[]) => h.listAuthenticators.mockResolvedValue(found(ids.map((id) => ({ id, name: id, added: "2027-01-01" }))));

beforeEach(() => {
  vi.resetAllMocks();
  h.readTwoStep.mockResolvedValue(found("ok"));
  h.needsBackup.mockResolvedValue(found(false));
  h.removeAuthenticator.mockResolvedValue(null);
});

async function open() {
  const go = vi.fn();
  const { result } = renderHook(() => useAuthenticators(go));
  await act(async () => {});
  return result;
}

it("a list that could not be reloaded is not shown, so its old buttons cannot be pressed", async () => {
  have("a", "b");
  const result = await open();
  h.readTwoStep.mockResolvedValue({ value: null, error: "We couldn't check that." });
  await act(() => result.current.remove("a"));
  expect(result.current.list).toBeNull();
  expect(result.current.problem).toBe("We couldn't check that.");
});

it("another tab removed one first: the last one stays", async () => {
  have("a", "b");
  const result = await open();
  have("b");
  await act(() => result.current.remove("b"));
  expect(h.removeAuthenticator).not.toHaveBeenCalled();
  expect(result.current.list?.map((x) => x.id)).toEqual(["b"]);
});

it("removes one when enough are left", async () => {
  have("a", "b");
  const result = await open();
  await act(() => result.current.remove("a"));
  expect(h.removeAuthenticator).toHaveBeenCalledWith("a");
});
