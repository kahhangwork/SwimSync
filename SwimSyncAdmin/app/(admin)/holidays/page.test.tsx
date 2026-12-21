import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import HolidaysPage from "./page";

const levels = vi.hoisted(() => ({ operations: "view", packages: "view" }));

vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ status: "ready", perms: { levels } }),
}));

vi.mock("./dao/holidays.repo", () => ({
  myTenantId: async () => "business",
  loadExtensionDays: async () => 2,
  fetchHolidayPage: async () => ({
    rows: [{ id: "h1", holiday_date: "2026-12-13", name: "Closure", void_count: 0 }],
    total: 1, scopeTotal: 1, offset: 0, revision: "a".repeat(64),
  }),
  fetchHolidayChoices: async () => ({ rows: [], total: 0, scopeTotal: 1, offset: 0, revision: "a".repeat(64) }),
}));

describe("Holidays permissions", () => {
  it.each([
    { operations: "view", packages: "edit" },
    { operations: "edit", packages: "view" },
  ])("Operations $operations and Packages $packages", async ({ operations, packages }) => {
    Object.assign(levels, { operations, packages });
    render(<HolidaysPage />);
    const row = within(await screen.findByRole("row", { name: /Closure/ }));
    for (const name of ["Import CSV", "Add holiday"]) {
      expect(!!screen.queryByRole("button", { name })).toBe(operations === "edit");
    }
    expect(screen.getByLabelText("Search holidays")).toBeTruthy();
    if (operations === "edit") {
      expect(row.getByRole("button", { name: "Void lessons" })).toHaveProperty("disabled", false);
      expect(row.getByRole("button", { name: "More actions" })).toBeTruthy();
    } else {
      expect(row.queryAllByRole("button")).toHaveLength(0);
    }
    expect(screen.getByRole("spinbutton", { name: /extends each affected package/ }))
      .toHaveProperty("disabled", packages !== "edit");
  });
});
