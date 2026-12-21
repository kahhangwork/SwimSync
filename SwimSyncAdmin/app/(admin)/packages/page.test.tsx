import { render, screen, fireEvent } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import PackagesPage from "./page";

const { access, list } = vi.hoisted(() => ({
  access: { status: "ready", tenantId: "tenant", perms: { levels: { packages: "none", operations: "edit" } } },
  list: vi.fn(() => ({
    categories: [{ id: "cat", name: "Group", class_count: 1, default_capacity: 7 }],
    tenantReferral: { enabled: false }, parents: [], activeProducts: [], products: [], pending: [], queue: [], childOptions: new Map(),
  })),
}));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => access }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("./domain/usePackageList", () => ({ usePackageList: list }));
vi.mock("./domain/useLowSettings", () => ({ useLowSettings: () => ({ loaded: true, threshold: "3", expiryDays: "7" }) }));
vi.mock("./ui/PendingPanel", () => ({ PendingPanel: () => null }));
vi.mock("./ui/HeldTable", () => ({ HeldTable: () => null }));
vi.mock("./ui/ProductsTable", () => ({ ProductsTable: ({ canEdit, openProductModal }: { canEdit: boolean; openProductModal: () => void }) =>
  canEdit ? <button onClick={openProductModal}>Open</button> : <span>Catalogue</span> }));

beforeEach(() => {
  access.perms.levels = { packages: "none", operations: "edit" };
});

it("refuses before data loads, preserves view data and discards edit dialogs on downgrade", () => {
  const calls = list.mock.calls.length;
  const { rerender } = render(<PackagesPage />);
  expect(list.mock.calls).toHaveLength(calls);
  access.perms.levels.packages = "edit";
  rerender(<PackagesPage />);
  expect(screen.getByText("Add category")).toBeTruthy();
  fireEvent.click(screen.getByText("Open"));
  expect(screen.getByText("Add package")).toBeTruthy();
  access.perms.levels.packages = "view";
  rerender(<PackagesPage />);
  expect(screen.queryByText("Add package")).toBeNull();
  expect(screen.getByText("Add category")).toBeTruthy();
  expect(screen.getByLabelText("Max students for Group").matches(":disabled")).toBe(false);
  expect(screen.getByText(/All-classes default/).nextElementSibling?.matches(":disabled")).toBe(true);
  access.perms.levels.operations = "view";
  rerender(<PackagesPage />);
  expect(screen.queryByText("Add category")).toBeNull();
  expect(screen.getByText("Catalogue")).toBeTruthy();
  expect(screen.getByText("Group")).toBeTruthy();
  expect(screen.getByLabelText("Max students for Group").matches(":disabled")).toBe(true);
  expect(screen.getByLabelText("Low-package threshold in lessons").matches(":disabled")).toBe(true);
  access.perms.levels.packages = "edit";
  access.perms.levels.operations = "edit";
  rerender(<PackagesPage />);
  expect(screen.getByText("Add category")).toBeTruthy();
  expect(screen.queryByText("Add package")).toBeNull();
  access.perms.levels.operations = "view";
  rerender(<PackagesPage />);
  expect(screen.queryByText("Add category")).toBeNull();
  expect(screen.getByLabelText("Max students for Group").matches(":disabled")).toBe(true);
  expect(screen.getByLabelText("Low-package threshold in lessons").matches(":disabled")).toBe(false);
  expect(screen.getByText(/All-classes default/).nextElementSibling?.matches(":disabled")).toBe(false);
  const original = list.getMockImplementation()!();
  const control = screen.getByLabelText("Max students for Group");
  list.mockReturnValueOnce({ ...original, ...{ loading: true, defaultsReady: true } });
  rerender(<PackagesPage />);
  expect(screen.getByLabelText("Max students for Group")).toBe(control);
  list.mockReturnValueOnce({ ...original, ...{ catalogueFailed: true } });
  rerender(<PackagesPage />);
  expect(screen.queryByText(/All-classes default/)).toBeNull();
  expect(screen.queryByText(/Could not load package defaults/)).toBeNull();
  expect(screen.getByLabelText("Max students for Group")).toBeTruthy();
  expect(screen.queryByText("Default:")).toBeNull();
  list.mockReturnValueOnce({ ...original, ...{ defaultsFailed: true } });
  rerender(<PackagesPage />);
  expect(screen.getByText(/Could not load package defaults/)).toBeTruthy();
  expect(screen.getByText("Default:")).toBeTruthy();
  expect(screen.queryByText(/All-classes default/)).toBeNull();
});

it("identifies missing categories and blocks repeat retries", () => {
  access.perms.levels.packages = "view";
  const original = list.getMockImplementation()!();
  list.mockReturnValueOnce({ ...original, ...{ categoriesFailed: true, loading: true, defaultsReady: true } });
  render(<PackagesPage />);
  expect(screen.getByText(/Could not load class categories/)).toBeTruthy();
  expect(screen.getByRole("button", { name: "Retry" }).matches(":disabled")).toBe(true);
  expect(screen.getByText(/All-classes default/)).toBeTruthy();
});
