import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ADMIN_AREAS } from "@/lib/permissions";
import { RolesSection } from "./RolesSection";

const reads = vi.hoisted(() => vi.fn());
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => ({ isOwner: true, tenantId: "business" }) }));
vi.mock("../dao/roles.repo", () => ({
  loadRoleData: () => reads(),
  updateRolePermissions: async () => ({ error: null }),
}));

const data = {
  roles: [{ id: "desk", name: "Front desk", standard_key: null }],
  holders: [],
  permissions: ADMIN_AREAS.map((area) => ({ role_id: "desk", area, level: area === "operations" ? "edit" : "view" })),
};

it("keeps a role's sort after a save, and locks editing until the new roles arrive", async () => {
  let finish!: (roles: typeof data) => void;
  reads.mockResolvedValueOnce(data).mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
  render(<RolesSection adminsChanged={0} onChanged={() => {}} />);
  const card = () => within(screen.getByRole("group", { name: "Front desk" }));
  const editColumn = () => card().getByRole("columnheader", { name: /Edit/ });
  await screen.findByRole("group", { name: "Front desk" });
  fireEvent.click(within(editColumn()).getByRole("button"));
  expect(editColumn().getAttribute("aria-sort")).toBe("ascending");

  fireEvent.click(screen.getByRole("button", { name: "Edit role Front desk" }));
  fireEvent.click(screen.getByRole("button", { name: "Save role" }));
  await screen.findByText("Role saved.");
  expect(screen.getByText("Updating roles…")).toBeTruthy();
  expect(editColumn().getAttribute("aria-sort")).toBe("ascending");
  expect(screen.queryByRole("button", { name: "Edit role Front desk" })).toBeNull();

  finish(data);
  await waitFor(() => expect(screen.getByRole("button", { name: "Edit role Front desk" })).toBeTruthy());
  expect(screen.queryByText("Updating roles…")).toBeNull();
  expect(editColumn().getAttribute("aria-sort")).toBe("ascending");
});
