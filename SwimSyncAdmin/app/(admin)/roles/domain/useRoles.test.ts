import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, type Mock, vi } from "vitest";
import { NO_ACCESS } from "@/lib/permissions";
import { useRoles } from "./useRoles";

let owner: boolean;
let read: Mock;
let update: Mock;
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ isOwner: owner, tenantId: "business" }) }));
vi.mock("../dao/roles.repo", () => ({
  loadRoleData: () => read(),
  deleteRole: async () => { throw new Error("offline"); },
  createRole: async () => ({ error: null }),
  updateRolePermissions: (...args: unknown[]) => update(...args),
}));
const grid = { ...NO_ACCESS, operations: "view", pricing: "edit" } as const;
const roles = Array.from({ length: 51 }, (_, i) => ({ id: String(i), name: "Role " + i, standard_key: null }));
const data = {
  roles, holders: [{ admin_role_id: "50" }],
  permissions: roles.flatMap(r => Object.entries(grid).map(([area, level]) => ({ role_id: r.id, area, level }))),
};

beforeEach(() => {
  owner = true;
  read = vi.fn().mockResolvedValue(data);
  update = vi.fn().mockResolvedValue({ error: null });
});

it("keeps the entire permissions draft and holder count when editing a filtered last-page role", async () => {
  const { result } = renderHook(useRoles);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.table.visible).toHaveLength(50);
  act(() => result.current.table.pager.onOffset(50));
  expect(result.current.table.visible.map(r => r.id)).toEqual(["50"]);
  act(() => result.current.table.onSearch("Role 50"));
  expect(result.current.table.visible[0].holders).toBe(1);
  act(() => result.current.openEdit(result.current.table.visible[0]));
  act(() => result.current.setDraftGrid({ ...grid, accounting: "edit" }));
  expect(result.current.saved).toEqual(grid);
  await act(async () => { await result.current.save(); });
  expect(update.mock.calls).toEqual([["50", { ...grid, accounting: "edit" }]]);
  expect(result.current.table.search).toBe("Role 50");
});

it("keeps editing unavailable after a failed read until a complete retry", async () => {
  read.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(useRoles);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.canEdit).toBe(false);
  expect(result.current.failed).toBe(true);
  await act(async () => { await result.current.retry(); });
  expect(result.current.failed).toBe(false);
  expect(result.current.canEdit).toBe(true);
  act(() => result.current.openNew());
  expect(result.current.saved).toEqual({ ...NO_ACCESS, operations: "view" });
});

it("does not enable role actions for readers", async () => {
  owner = false;
  const { result } = renderHook(useRoles);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.canEdit).toBe(false);
  expect(result.current.table.total).toBe(51);
});

it("retains the full draft and unlocks the editor if the write rejects", async () => {
  update.mockRejectedValueOnce(new Error("offline"));
  const { result } = renderHook(useRoles);
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.openEdit(result.current.table.visible[0]));
  act(() => result.current.setDraftGrid({ ...grid, wages: "edit" }));
  await act(async () => { await result.current.save(); });
  expect(result.current.saving).toBe(false);
  expect(result.current.saveError).toBeTruthy();
  expect(result.current.draftGrid).toEqual({ ...grid, wages: "edit" });
});

it("allows dismissal after a rejected deletion", async () => {
  const { result } = renderHook(useRoles);
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => result.current.askRemove(result.current.table.visible[0]));
  await act(async () => { await result.current.confirmRemove(); });
  expect(result.current.deleting).toBe(false);
  expect(result.current.deleteError).toBeTruthy();
});

it("confirms a save outside the current search", async () => {
  const { result } = renderHook(useRoles);
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => { result.current.table.onSearch("Role 50"); result.current.openNew(); });
  act(() => result.current.setDraftName("Viewer"));
  await act(async () => { await result.current.save(); });
  expect(result.current.notice).toContain("Role saved");
  expect(result.current.notice).not.toContain("Viewer");
});
