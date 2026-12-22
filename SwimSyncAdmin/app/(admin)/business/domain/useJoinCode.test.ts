import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { loadJoinCode: vi.fn() },
  rpc: { regenerateJoinCode: vi.fn() },
}));
vi.mock("../dao/business.repo", () => repo);
vi.mock("../dao/business.rpc", () => rpc);
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ tenantId: "t1", perms: { levels: { profile: "edit" } } }),
}));

import { useJoinCode } from "./useJoinCode";

const loaded = async () => {
  const h = renderHook(() => useJoinCode());
  await waitFor(() => expect(h.result.current.code).toBe("SWIM-OLD1"));
  return h;
};

beforeEach(() => {
  vi.resetAllMocks();
  repo.loadJoinCode.mockResolvedValue({ data: { join_code: "SWIM-OLD1" }, error: null });
});

describe("useJoinCode", () => {
  it("shows the new code", async () => {
    rpc.regenerateJoinCode.mockResolvedValue({ data: "SWIM-NEW1", error: null });
    const h = await loaded();
    await act(() => h.result.current.regenerate());
    expect(rpc.regenerateJoinCode).toHaveBeenCalledWith("t1");
    expect(h.result.current.code).toBe("SWIM-NEW1");
  });

  it("shows why a new code was refused and keeps the old one", async () => {
    rpc.regenerateJoinCode.mockResolvedValue({ data: null, error: { message: "not allowed" } });
    const h = await loaded();
    await act(() => h.result.current.regenerate());
    expect(h.result.current.error).toContain("not allowed");
    expect(h.result.current.code).toBe("SWIM-OLD1");
  });

  it("says when the code could not be loaded", async () => {
    repo.loadJoinCode.mockResolvedValue({ data: null, error: { message: "offline" } });
    const h = renderHook(() => useJoinCode());
    await waitFor(() => expect(h.result.current.error).toMatch(/could not load the join code/i));
    expect(h.result.current.code).toBeNull();
  });
});
