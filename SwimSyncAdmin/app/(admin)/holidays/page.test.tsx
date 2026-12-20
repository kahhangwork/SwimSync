import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import HolidaysPage from "./page";

const levels = vi.hoisted(() => ({ operations: "view", packages: "view" }));

vi.mock("@/components/PermissionsProvider", () => ({
  usePermissions: () => ({ status: "ready", perms: { levels } }),
}));

vi.mock("./domain/useHolidays", () => ({
  useHolidays: () => ({
    holidays: [{ id: "h1", holiday_date: "2026-12-13", name: "Closure" }],
    voidCounts: {},
    loading: false,
    loadFailed: false,
    busy: false,
    addModal: false,
    extDays: 2,
    fileInput: { current: null },
  }),
}));

describe("Holidays permissions", () => {
  it.each([
    { operations: "view", packages: "edit" },
    { operations: "edit", packages: "view" },
  ])("Operations $operations and Packages $packages", ({ operations, packages }) => {
    Object.assign(levels, { operations, packages });
    render(<HolidaysPage />);
    const row = within(screen.getByRole("row", { name: /Closure/ }));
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
