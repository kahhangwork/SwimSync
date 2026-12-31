import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { NO_ACCESS } from "@/lib/permissions";
import type { AdminRow } from "../types";
import { AdminsTable } from "./AdminsTable";

const roles = ["Visitor", "Supervisor", "Restricted"].map(name => ({ id: name, name, grid: NO_ACCESS, standardKey: null }));
const row = (id: string, patch: Partial<AdminRow> = {}): AdminRow => ({
  id, fullName: "Desk " + id, email: "mail-" + id, phone: null, isOwner: false, isCoach: false,
  status: "active", roleId: "Visitor", ...patch,
});
const owner = row("owner", { isOwner: true });
const invited = row("a", { fullName: "Desk", status: "invited", roleId: "Supervisor", isCoach: true });
const inactive = row("b", { fullName: "Desk", status: "deactivated" });
const blank = row("z", { fullName: "", roleId: null, status: null });

function table(admins: AdminRow[], isOwner = true, busyRow: string | null = null) {
  const actions = { rowAction: vi.fn(), changeRole: vi.fn(), openDelete: vi.fn() };
  render(<AdminsTable admins={admins} loading={false} isOwner={isOwner} roles={roles}
    assignable={[roles[0]]} busyRow={busyRow} {...actions} />);
  return actions;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const search = (value: string) => fireEvent.change(screen.getByLabelText("Search admins"), { target: { value } });
const visible = () => screen.getAllByRole("row").slice(1).map(r => within(r).getAllByRole("cell")[1].textContent);
const forAdmin = (a: AdminRow) => within(screen.getByRole("row", { name: new RegExp(a.email) }));

it("pages the sorted result and resets on a literal cross-page search", () => {
  const rows = Array.from({ length: 51 }, (_, i) => row(String(i)));
  table(rows.slice().reverse(), false);
  expect(visible()).toEqual(rows.slice(0, 50).map(a => a.email));
  click("Next");
  expect(visible()).toEqual(["mail-50"]);
  search("MAIL-1");
  expect(visible()).toEqual(rows.filter(a => a.email.startsWith("mail-1")).map(a => a.email));
  search("%_,");
  expect(screen.getByText("No matching admins.")).toBeTruthy();
  click("Clear all");
  expect(visible()).toHaveLength(50);
});

it("disambiguates namesakes by email, keeps ties stable and targets the chosen ID", async () => {
  const { changeRole, rowAction, openDelete } = table([inactive, invited]);
  expect(visible()).toEqual(["mail-a", "mail-b"]);
  click("Name");
  expect(visible()).toEqual(["mail-a", "mail-b"]);
  click("Filters");
  const dialog = within(screen.getByRole("dialog"));
  expect(dialog.getAllByRole("option").map(o => o.textContent)).toEqual(["Name", "Email", "Phone", "Type", "Role", "Status"]);
  await dialog.findByRole("checkbox", { name: /Desk.*mail-b/ });
  fireEvent.click(dialog.getByRole("checkbox", { name: /Desk.*mail-a/ }));
  click("Apply");
  expect(visible()).toEqual(["mail-a"]);
  const select = screen.getByLabelText("Role for Desk");
  expect(within(select).getAllByRole("option").map(o => o.textContent)).toEqual(["Visitor", "Supervisor"]);
  fireEvent.change(select, { target: { value: "Visitor" } });
  expect(changeRole.mock.calls).toEqual([[invited, "Visitor"]]);
  click("Resend invite");
  expect(rowAction.mock.calls).toEqual([[invited, "/api/resend-admin-invite"]]);
  click("More actions");
  click("Delete");
  expect(openDelete.mock.calls).toEqual([[invited]]);
});

it("sorts displayed roles with blanks last and keeps non-managers read-only", async () => {
  table([blank, invited, inactive, owner], false);
  expect(forAdmin(blank).queryByRole("option")).toBeNull();
  click("Role");
  expect(visible()).toEqual(["mail-owner", "mail-a", "mail-b", "mail-z"]);
  click("Role");
  expect(visible()).toEqual(["mail-b", "mail-a", "mail-owner", "mail-z"]);
  for (const a of [blank, invited, inactive, owner]) {
    expect(forAdmin(a).queryByRole("button")).toBeNull();
    expect(forAdmin(a).queryByRole("combobox")).toBeNull();
  }
  search("Admin + Coach");
  expect(visible()).toEqual(["mail-a"]);
  search("Supervisor");
  expect(visible()).toEqual(["mail-a"]);
  search("Everything (owner)");
  expect(visible()).toEqual(["mail-owner"]);
  click("Clear all");
  click("Filters");
  fireEvent.change(screen.getByLabelText("Filter column"), { target: { value: "status" } });
  fireEvent.click(await screen.findByRole("checkbox", { name: "Owner" }));
  fireEvent.click(screen.getByRole("checkbox", { name: /Blank/ }));
  click("Apply");
  expect(visible()).toEqual(["mail-owner", "mail-z"]);
});

it("keeps owners protected and busy accounts disabled after narrowing", () => {
  const { rowAction } = table([owner, invited, inactive, blank], true, invited.id);
  expect(forAdmin(owner).queryByRole("button")).toBeNull();
  expect(forAdmin(owner).queryByRole("combobox")).toBeNull();
  expect(forAdmin(blank).getByRole("combobox")).toHaveProperty("value", "");
  search("invited");
  expect(screen.getByLabelText("Role for Desk")).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: "Resend invite" })).toHaveProperty("disabled", true);
  search("deactivated");
  click("Reactivate");
  expect(rowAction.mock.calls).toEqual([[inactive, "/api/reactivate-admin"]]);
});

it("finds a phone without formatting and searches the displayed status", () => {
  const active = row("current", { phone: "+12025550123" });
  table([active, inactive, owner], false);
  search("active");
  expect(visible()).toEqual(["mail-current"]);
  search("2025550123");
  expect(visible()).toEqual(["mail-current"]);
  search("+12025550123");
  expect(visible()).toEqual(["mail-current"]);
});

it("asks before deactivating, naming the person, and leaves them alone on no", () => {
  const plain = row("plain");
  const { rowAction } = table([invited, plain]);
  const ask = (a: AdminRow) => {
    fireEvent.click(forAdmin(a).getByRole("button", { name: "More actions" }));
    click("Deactivate");
  };
  ask(plain);
  expect(screen.getByRole("heading", { name: "Deactivate Desk plain?" })).toBeTruthy();
  expect(screen.queryByText(/They can still use the coach app/)).toBeNull();
  click("Go back");
  expect(rowAction).not.toHaveBeenCalled();
  ask(invited);
  expect(screen.getByText(/loses admin access at once/).textContent).toBe("mail-a loses admin access at once. They can still use the coach app unless their coaching is disabled.");
  click("Yes, deactivate");
  expect(screen.queryByText(/loses admin access at once/)).toBeNull();
  expect(rowAction.mock.calls).toEqual([[invited, "/api/deactivate-admin"]]);
});
