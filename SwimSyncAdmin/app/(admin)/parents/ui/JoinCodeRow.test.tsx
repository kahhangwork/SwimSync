import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { NO_ACCESS } from "@/lib/permissions";

const h = vi.hoisted(() => ({ permissions: { current: {} as object }, load: vi.fn(), write: vi.fn() }));
vi.mock("@/components/PermissionsProvider", () => ({ usePermissions: () => h.permissions.current }));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("../dao/parents.repo", () => ({
  loadJoinCode: (...args: unknown[]) => h.load(...args),
  fetchFamilyPage: async () => ({ rows: [], total: 0, scopeTotal: 0, offset: 0, revision: "r", summary: { canSeePayment: false } }),
  fetchFamilyChoices: vi.fn(),
}));

import ParentsPage from "../page";

const signIn = (profile: "none" | "view") => {
  h.permissions.current = { status: "ready", tenantId: "t1", perms: { levels: { ...NO_ACCESS, operations: "edit", profile } } };
};

beforeEach(() => {
  signIn("none");
  h.load = vi.fn().mockResolvedValue({ data: { join_code: "SWIM-TEST" }, error: null });
  h.write = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText: h.write }, configurable: true });
});

it("shows front desk the join code to copy, with no way to change it", async () => {
  render(<ParentsPage />);
  const row = await screen.findByTestId("join-code");
  expect(row.textContent).toContain("Parent join codeSWIM-TEST");
  expect(screen.queryByRole("link", { name: "Business profile" })).toBeNull();
  expect(screen.queryByRole("button", { name: /generate/i })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  await screen.findByText("Copied");
  expect(h.write).toHaveBeenCalledWith("SWIM-TEST");
});

it("says when the copy was refused", async () => {
  h.write.mockRejectedValue(new Error("denied"));
  render(<ParentsPage />);
  fireEvent.click(await screen.findByRole("button", { name: "Copy" }));
  await screen.findByText("Could not copy. Select the code and copy it.");
});

it("links to Business profile for a role that can open it", async () => {
  signIn("view");
  render(<ParentsPage />);
  expect((await screen.findByRole("link", { name: "Business profile" })).getAttribute("href")).toBe("/business");
});

it("says a failed read failed", async () => {
  h.load.mockResolvedValue({ data: null, error: { message: "x" } });
  render(<ParentsPage />);
  await screen.findByText("Could not load the join code.");
  expect(screen.queryByTestId("join-code")).toBeNull();
});
