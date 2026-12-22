import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ADMIN_AREAS, NO_ACCESS } from "@/lib/permissions";

const { db, api, roles, assign } = vi.hoisted(() => ({
  db: { roles: [] as { id: string; name: string }[], admins: [] as { id: string; name: string; roleId: string; status?: string }[] },
  api: { listAdmins: vi.fn(), authedFetch: vi.fn() },
  roles: { loadRoleData: vi.fn(), createRole: vi.fn(), renameRole: vi.fn(), updateRolePermissions: vi.fn(), deleteRole: vi.fn() },
  assign: vi.fn(),
}));
let owner: boolean;
vi.mock("@/components/SectionTabs", () => ({ SectionTabs: () => null }));
vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ isOwner: owner, tenantId: "t1", perms: { levels: { ...NO_ACCESS, admins: owner ? "edit" : "view" } } }),
}));
vi.mock("../dao/admins.api", () => api);
vi.mock("../dao/admins.repo", () => ({ assignRole: assign }));
vi.mock("../dao/admins.rpc", () => ({ removeAdminRole: vi.fn() }));
vi.mock("../../roles/dao/roles.repo", () => roles);

import AdminsPage from "../page";
import RolesPage from "../../roles/page";

const roleRows = () => ({
  roles: db.roles.map((r) => ({ ...r, standard_key: null })),
  permissions: db.roles.flatMap((r) => ADMIN_AREAS.map((area) => ({ role_id: r.id, area, level: area === "operations" ? "view" : "none" }))),
});
const adminList = async () => ({
  ...roleRows(), callerIsOwner: owner,
  admins: db.admins.map((a) => ({
    id: a.id, fullName: a.name, email: `${a.id}@x.test`, phone: null, isOwner: false, isCoach: false, status: a.status ?? "active", roleId: a.roleId,
  })),
});
const roleData = async () => ({ ...roleRows(), holders: db.admins.map((a) => ({ admin_role_id: a.roleId })) });

beforeEach(() => {
  vi.resetAllMocks();
  owner = true;
  db.roles = [{ id: "desk", name: "Front desk" }, { id: "mgr", name: "Manager" }];
  db.admins = [{ id: "ana", name: "Ana", roleId: "desk" }];
  api.listAdmins.mockImplementation(adminList);
  roles.loadRoleData.mockImplementation(roleData);
  roles.createRole.mockImplementation(async (name: string) => { db.roles.push({ id: name, name }); return { error: null }; });
  roles.renameRole.mockImplementation(async (id: string, name: string) => { db.roles.find((r) => r.id === id)!.name = name; return { error: null }; });
  roles.updateRolePermissions.mockResolvedValue({ error: null });
  roles.deleteRole.mockImplementation(async (id: string) => { db.roles = db.roles.filter((r) => r.id !== id); return { error: null }; });
  assign.mockImplementation(async (id: string, roleId: string) => { db.admins.find((a) => a.id === id)!.roleId = roleId; return { error: null }; });
});

const button = (name: string) => screen.getByRole("button", { name });
const card = (name: string) => within(screen.getByRole("group", { name }));
const picker = () => screen.getByLabelText<HTMLSelectElement>("Role for Ana");
const choices = () => within(picker()).getAllByRole("option").map((o) => o.textContent);

async function show(Page = AdminsPage) {
  const view = render(<Page />);
  await waitFor(() => { picker(); card("Manager"); });
  return view;
}

function held<T>(mock: { mockReturnValueOnce: (p: Promise<T>) => unknown }) {
  let settle!: { ok: (value: T) => void; fail: () => void };
  mock.mockReturnValueOnce(new Promise<T>((ok, no) => { settle = { ok, fail: () => no(new Error("offline")) }; }));
  return settle;
}

it("shows the same heading, people and roles at both addresses, people first", async () => {
  const shown = [];
  for (const Page of [AdminsPage, RolesPage]) {
    const { container, unmount } = await show(Page);
    expect(screen.getAllByRole("heading", { level: 1 }).map((h) => h.textContent)).toEqual(["Admins and roles"]);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Admins", "Roles"]);
    expect((await screen.findByTestId("list-count")).textContent).toBe("Total admins: 1");
    button("Invite admin");
    button("New role");
    shown.push(container.textContent);
    unmount();
  }
  expect(shown[0]).toBe(shown[1]);
});

it("keeps the roles working when the admins fail to load, and the other way round", async () => {
  api.listAdmins.mockResolvedValueOnce(null);
  const first = render(<AdminsPage />);
  await screen.findByText("Could not load admin accounts. Please try again.");
  await waitFor(() => card("Manager"));
  button("New role");
  fireEvent.click(button("Retry"));
  await waitFor(picker);
  first.unmount();

  roles.loadRoleData.mockRejectedValueOnce(new Error("offline"));
  render(<AdminsPage />);
  await screen.findByText(/Could not load roles\./);
  await waitFor(picker);
  button("Invite admin");
  fireEvent.click(button("Retry"));
  await waitFor(() => card("Manager"));
});

it("offers no action to someone who only views", async () => {
  owner = false;
  render(<AdminsPage />);
  await screen.findByText("Only the business owner can change roles.");
  await screen.findByText("Ana");
  for (const name of ["Invite admin", "New role", "More actions"]) expect(screen.queryByRole("button", { name })).toBeNull();
  expect(screen.queryByLabelText("Role for Ana")).toBeNull();
});

it("puts a new, renamed or deleted role in the admins' picker without a reload", async () => {
  await show();
  expect(choices()).toEqual(["Front desk", "Manager"]);

  fireEvent.click(button("New role"));
  fireEvent.change(screen.getByLabelText("Role name"), { target: { value: "Viewer" } });
  fireEvent.click(button("Save role"));
  await waitFor(() => expect(choices()).toEqual(["Front desk", "Manager", "Viewer"]));

  fireEvent.click(await screen.findByRole("button", { name: "Edit role Viewer" }));
  fireEvent.change(screen.getByLabelText("Role name"), { target: { value: "Reader" } });
  fireEvent.click(button("Save role"));
  await waitFor(() => expect(choices()).toEqual(["Front desk", "Manager", "Reader"]));

  await waitFor(() => card("Reader"));
  fireEvent.click(card("Reader").getByRole("button", { name: "More actions" }));
  fireEvent.click(button("Delete"));
  fireEvent.click(button("Delete role"));
  await waitFor(() => expect(choices()).toEqual(["Front desk", "Manager"]));
});

it("moves the holder count and Delete when an admin changes role", async () => {
  await show();
  card("Front desk").getByText("1 admin");
  card("Manager").getByText("Nobody holds this role");

  fireEvent.change(picker(), { target: { value: "mgr" } });
  await waitFor(() => card("Manager").getByText("1 admin"));
  card("Front desk").getByText("Nobody holds this role");
  expect(card("Manager").queryByRole("button", { name: "More actions" })).toBeNull();
  fireEvent.click(card("Front desk").getByRole("button", { name: "More actions" }));
  button("Delete");
});

it("keeps an open role draft, and can still save it, while and after the other half's change reloads the roles", async () => {
  await show();
  const assigned = held<{ error: null }>(assign);
  const reload = held(roles.loadRoleData);
  fireEvent.change(picker(), { target: { value: "mgr" } });
  fireEvent.click(button("Edit role Manager"));
  fireEvent.change(screen.getByLabelText("Role name"), { target: { value: "Head coach" } });
  await act(async () => assigned.ok({ error: null }));
  await waitFor(() => expect(roles.loadRoleData).toHaveBeenCalledTimes(2));
  expect(screen.getByLabelText("Role name")).toHaveProperty("value", "Head coach");
  card("Manager");
  await act(async () => reload.fail());
  await screen.findByText(/Could not load roles\./);
  expect(screen.getByLabelText("Role name")).toHaveProperty("value", "Head coach");
  fireEvent.click(button("Save role"));
  await waitFor(() => expect(roles.renameRole.mock.calls).toEqual([["mgr", "Head coach"]]));
  await waitFor(() => card("Head coach"));
});

it("keeps an open invite and its role while a role change reloads the admins", async () => {
  await show();
  const reload = held(api.listAdmins);
  fireEvent.click(button("New role"));
  fireEvent.change(screen.getByLabelText("Role name"), { target: { value: "Viewer" } });
  fireEvent.click(button("Save role"));
  await waitFor(() => expect(api.listAdmins).toHaveBeenCalledTimes(2));
  fireEvent.click(button("Invite admin"));
  fireEvent.change(screen.getByPlaceholderText("Priya Nair"), { target: { value: "Bo" } });
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "mgr" } });
  await act(async () => reload.ok(await adminList()));
  expect(screen.getByPlaceholderText("Priya Nair")).toHaveProperty("value", "Bo");
  expect(screen.getByLabelText("Role")).toHaveProperty("value", "mgr");
  expect(choices()).toContain("Viewer");
});

it("never sends an invite with a role that was just deleted", async () => {
  await show();
  api.authedFetch.mockResolvedValue({ ok: false, json: { error: "Stop here" } });
  const reload = held(api.listAdmins);
  fireEvent.click(card("Manager").getByRole("button", { name: "More actions" }));
  fireEvent.click(button("Delete"));
  fireEvent.click(button("Delete role"));
  await waitFor(() => expect(api.listAdmins).toHaveBeenCalledTimes(2));
  fireEvent.click(button("Invite admin"));
  fireEvent.change(screen.getByPlaceholderText("Priya Nair"), { target: { value: "Bo" } });
  fireEvent.change(screen.getByPlaceholderText("admin@example.com"), { target: { value: "bo@x.test" } });
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "mgr" } });
  await act(async () => reload.ok(await adminList()));
  expect(screen.getByLabelText("Role")).toHaveProperty("value", "");
  fireEvent.click(button("Send invite"));
  expect(screen.getByText("Choose a role.")).toBeTruthy();
  expect(api.authedFetch).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Role"), { target: { value: "desk" } });
  fireEvent.click(button("Send invite"));
  await screen.findByText("Stop here");
  expect(api.authedFetch.mock.calls[0][1]).toMatchObject({ roleId: "desk" });
});

it("asks for a role when the one it had preselected is deleted, never picking another", async () => {
  db.admins = [{ id: "ana", name: "Ana", roleId: "mgr" }];
  await show();
  const reload = held(api.listAdmins);
  fireEvent.click(card("Front desk").getByRole("button", { name: "More actions" }));
  fireEvent.click(button("Delete"));
  fireEvent.click(button("Delete role"));
  await waitFor(() => expect(api.listAdmins).toHaveBeenCalledTimes(2));
  fireEvent.click(button("Invite admin"));
  expect(screen.getByLabelText("Role")).toHaveProperty("value", "desk");
  await act(async () => reload.ok(await adminList()));
  expect(screen.getByLabelText("Role")).toHaveProperty("value", "");
});

it("shows a role's new name in both halves when only its permissions were refused", async () => {
  await show();
  roles.updateRolePermissions.mockResolvedValue({ error: { message: "not allowed" } });
  fireEvent.click(button("Edit role Manager"));
  fireEvent.change(screen.getByLabelText("Role name"), { target: { value: "Lead" } });
  fireEvent.click(button("Save role"));
  await screen.findByText("not allowed");
  await waitFor(() => expect(choices()).toEqual(["Front desk", "Lead"]));
  await waitFor(() => card("Lead"));
  expect(screen.getByLabelText("Role name")).toHaveProperty("value", "Lead");
});

const lost = [
  ["never answers", () => Promise.reject(new Error("offline"))],
  ["answers with a network error", async () => ({ error: { message: "Failed to fetch" }, status: 0 })],
] as const;

it.each(lost)("shows the role the school now has, and says so, when a role change %s", async (_how, reply) => {
  await show();
  assign.mockImplementation((id: string, roleId: string) => {
    db.admins.find((a) => a.id === id)!.roleId = roleId;
    return reply();
  });
  fireEvent.change(picker(), { target: { value: "mgr" } });
  await screen.findByText("Connection lost while changing the role for Ana. Check the role shown before trying again.");
  await waitFor(() => expect([picker().value, picker().disabled]).toEqual(["mgr", false]));
  screen.getByText(/^Connection lost while changing/);
  await waitFor(() => card("Manager").getByText("1 admin"));
});

it("re-reads the role and keeps the reason when a role change is refused", async () => {
  await show();
  assign.mockImplementation(async () => {
    db.admins[0].roleId = "mgr";
    return { error: { message: "not allowed" } };
  });
  fireEvent.change(picker(), { target: { value: "mgr" } });
  await waitFor(() => expect(picker().value).toBe("mgr"));
  screen.getByText("not allowed");
});

it("says both things and offers Retry when the role can't be re-read either", async () => {
  await show();
  assign.mockImplementation(lost[0][1]);
  api.listAdmins.mockResolvedValueOnce(null);
  fireEvent.change(picker(), { target: { value: "mgr" } });
  await screen.findByText(/^Connection lost while changing .* Could not load admin accounts\. Please try again\.$/);
  expect(screen.getByText("Ana").closest("[hidden]")).not.toBeNull();
  fireEvent.click(button("Retry"));
  await waitFor(picker);
  expect(picker().closest("[hidden]")).toBeNull();
  expect(picker().value).toBe("desk");
});

it("keeps the role just picked in an open invite while a resend finishes", async () => {
  db.admins = [{ id: "ana", name: "Ana", roleId: "desk", status: "invited" }];
  await show();
  const resend = held<{ ok: boolean; json: object }>(api.authedFetch);
  const reload = held(api.listAdmins);
  fireEvent.click(button("Resend invite"));
  fireEvent.click(button("Invite admin"));
  const role = () => screen.getByLabelText("Role");
  fireEvent.change(role(), { target: { value: "mgr" } });
  await act(async () => resend.ok({ ok: true, json: {} }));
  await waitFor(() => expect(api.listAdmins).toHaveBeenCalledTimes(2));
  expect(role()).toHaveProperty("value", "mgr");
  await act(async () => reload.ok(await adminList()));
  expect(role()).toHaveProperty("value", "mgr");
});
