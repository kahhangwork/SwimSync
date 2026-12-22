import { createElement } from "react";
import AdminsPage from "../page";
import { act, fireEvent, render, screen, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi, type Mock } from "vitest";
import { ADMIN_AREAS, NO_ACCESS } from "@/lib/permissions";
import { useAdmins } from "./useAdmins";

let list: Mock;
vi.mock("../dao/admins.api", () => ({ listAdmins: () => list(), authedFetch: async () => ({ ok: true, json: { phoneSaved: false } }) }));
vi.mock("../dao/admins.rpc", () => ({}));
vi.mock("../dao/admins.repo", () => ({
  getUser: async () => ({ data: { user: null } }),
  loadProfiles: async () => ({ data: [] }),
  loadTenants: async () => ({ data: [] }),
  loadRoles: async () => ({ data: [] }),
  loadCoaches: async () => ({ data: [] }),
  loadRolePermissions: async () => ({ data: [] }),
}));
vi.mock("../../roles/dao/roles.repo", () => ({ loadRoleData: async () => ({ roles: [], permissions: [], holders: [] }) }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ perms: { levels: { ...NO_ACCESS, operations: "view", admins: "edit" } }, isOwner: false, tenantId: "business" }),
}));

const account = { id: "profile", fullName: "Test", email: "test@example.invalid", phone: null,
  status: "deactivated", roleId: "role", isCoach: true, isOwner: false };
const payload = {
  admins: [account], callerIsOwner: false,
  roles: [{ id: "role", name: "Admin", standard_key: null }],
  permissions: ADMIN_AREAS.map(area => ({ role_id: "role", area, level: "edit" })),
};
beforeEach(() => { list = vi.fn(); });

it("publishes a complete result and respects assignment ceilings", async () => {
  list.mockResolvedValue(payload);
  const { result } = renderHook(useAdmins);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.admins).toEqual([account]);
  expect(result.current.roles).toHaveLength(1);
  expect(result.current.assignable).toEqual([]);
  expect(result.current.canManage).toBe(true);
});

it.each([null, {}, { ...payload, admins: [account, account] }, { ...payload, permissions: payload.permissions.slice(1) },
  { ...payload, admins: [{ ...account, status: "unknown" }] }])("refuses incomplete or denied data %#", async data => {
  list.mockResolvedValue(data);
  const { result } = renderHook(useAdmins);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.loadFailed).toBe(true);
  expect(result.current.admins).toEqual([]);
  expect(result.current.canManage).toBe(false);
  expect(result.current.pageError).toBeTruthy();
});

it("discards a late response after a newer denial and supports retry", async () => {
  let resolve!: (data: unknown) => void;
  list.mockReturnValueOnce(new Promise(done => { resolve = done; })).mockRejectedValueOnce(new Error("offline")).mockResolvedValue(payload);
  const { result } = renderHook(useAdmins);
  await act(async () => { await result.current.reload(); });
  await act(async () => { resolve(payload); });
  expect(result.current.loadFailed).toBe(true);
  expect(result.current.admins).toEqual([]);
  await act(async () => { await result.current.reload(); });
  expect(result.current.loadFailed).toBe(false);
  expect(result.current.admins).toEqual([account]);
});

it("loads a reassigned owner who still has a role", async () => {
  list.mockResolvedValue({ ...payload, admins: [{ ...account, isOwner: true, status: "active" }] });
  const { result } = renderHook(useAdmins);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.admins[0]?.isOwner).toBe(true);
});

it("retains the load failure alongside a partial invite warning", async () => {
  list.mockResolvedValueOnce(payload).mockResolvedValue(null);
  const { result } = renderHook(useAdmins);
  await waitFor(() => expect(result.current.loading).toBe(false));
  act(() => {
    result.current.setName("Test");
    result.current.setEmail("test@example.invalid");
  });
  await act(async () => { await result.current.handleInvite(); });
  expect(result.current.pageError).toMatch(/could not load/i);
  expect(result.current.pageError).toMatch(/phone/i);
});

it("restores the same search after a failed refresh and retry", async () => {
  list.mockResolvedValueOnce(payload).mockResolvedValueOnce(null).mockResolvedValueOnce(payload);
  render(createElement(AdminsPage));
  await screen.findByText(account.email);
  fireEvent.change(screen.getByLabelText("Search admins"), { target: { value: "Test" } });
  fireEvent.click(screen.getByRole("button", { name: "Reactivate" }));
  expect(await screen.findByText(/change succeeded/i)).toBeTruthy();
  fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
  await screen.findByText(account.email);
  expect(screen.getByLabelText("Search admins")).toHaveProperty("value", "Test");
});
