import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";

const { repo, rpc } = vi.hoisted(() => ({
  repo: { loadTenant: vi.fn(), renameTenant: vi.fn() },
  rpc: { regenerateJoinCode: vi.fn() },
}));
vi.mock("../dao/business.repo", () => repo);
vi.mock("../dao/business.rpc", () => rpc);
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ tenantId: "t1", perms: { levels: { profile: "edit" } } }),
}));

import { useBusiness } from "./useBusiness";

const loaded = async () => {
  const h = renderHook(() => useBusiness());
  await waitFor(() => expect(h.result.current.tenant).not.toBeNull());
  return h;
};

beforeEach(() => {
  vi.resetAllMocks();
  repo.loadTenant.mockResolvedValue({ data: { id: "t1", display_name: "Splash", join_code: "SWIM-OLD1" }, error: null });
});

describe("useBusiness", () => {
  it("shows why a new code was refused and keeps the old one", async () => {
    rpc.regenerateJoinCode.mockResolvedValue({ data: null, error: { message: "not allowed" } });
    const h = await loaded();
    await act(() => h.result.current.handleRegenerate());
    expect(h.result.current.error).toContain("not allowed");
    expect(h.result.current.tenant?.join_code).toBe("SWIM-OLD1");
  });

  it("shows why a rename was refused and stays in the editor", async () => {
    repo.renameTenant.mockResolvedValue({ error: { message: "no" } });
    const h = await loaded();
    act(() => {
      h.result.current.setEditingName(true);
      h.result.current.setNameDraft("New name");
    });
    await act(() => h.result.current.handleSaveName());
    expect(h.result.current).toMatchObject({ editingName: true, tenant: { display_name: "Splash" } });
    expect(h.result.current.error).toContain("Could not save the name");
  });

  it("a slow rename does not bring back the code that was just replaced", async () => {
    let finish = (_: { error: null }) => {};
    repo.renameTenant.mockReturnValue(new Promise((r) => (finish = r)));
    rpc.regenerateJoinCode.mockResolvedValue({ data: "SWIM-NEW1", error: null });
    const h = await loaded();
    act(() => h.result.current.setNameDraft("New name"));
    const saving = act(() => h.result.current.handleSaveName());
    await act(() => h.result.current.handleRegenerate());
    finish({ error: null });
    await saving;
    expect(h.result.current.tenant).toMatchObject({ display_name: "New name", join_code: "SWIM-NEW1" });
  });
});
