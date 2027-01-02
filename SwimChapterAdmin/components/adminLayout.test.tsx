import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { h, through } = vi.hoisted(() => ({
  h: { rpc: vi.fn() },
  through: ({ children }: { children?: React.ReactNode }) => children,
}));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: (...args: unknown[]) => h.rpc(...args) } }));
vi.mock("@/components/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/settings/SettingsNav", () => ({ SettingsNav: () => null }));
vi.mock("@/components/AuthGuard", () => ({ AuthGuard: through }));
vi.mock("@/components/RequiresTenant", () => ({ RequiresTenant: through }));
vi.mock("@/components/PermissionsProvider", () => ({ PermissionsProvider: through, usePermissions: () => ({ tenantId: null }) }));
vi.mock("@/components/NavCountsProvider", () => ({ NavCountsProvider: through }));

import AdminLayout from "@/app/(admin)/layout";
import { PaymentTagField } from "./PaymentTagField";

it("a failed payment tag save is still shown after moving to another admin page", async () => {
  let answer!: (value: unknown) => void;
  h.rpc.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  const view = render(
    <AdminLayout>
      <PaymentTagField student={{ id: "s1", full_name: "Mia Tan" }} tag="monthly" canEdit onSaved={() => {}} />
    </AdminLayout>
  );
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "package" } });
  view.rerender(<AdminLayout><p>Another page</p></AdminLayout>);
  await act(async () => answer({ status: 0, error: { message: "Failed to fetch" } }));
  expect(screen.getByRole("alert").textContent).toContain("Payment tag for Mia Tan. The connection dropped");
});
