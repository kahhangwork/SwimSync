import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ActionsDrawer } from "./ActionsDrawer";
import type { ActionsDrawerState } from "../domain/useActionsDrawer";
import type { StudentRow } from "../types";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

function show(is_active: boolean) {
  const student = { id: "s1", full_name: "Ethan Tan", is_active, classes: [], parent_id: null } as unknown as StudentRow;
  const drawer: ActionsDrawerState = { drawerFor: student, drawerReferral: null, open: vi.fn(), close: vi.fn() };
  const on = {
    onInvite: vi.fn(), onContact: vi.fn(), onRename: vi.fn(), onGender: vi.fn(), onDob: vi.fn(), onGrade: vi.fn(),
    onInactive: vi.fn(), onActive: vi.fn(), onRemove: vi.fn(), onAddClass: vi.fn(),
  };
  render(<ActionsDrawer drawer={drawer} {...on} />);
  fireEvent.click(screen.getByRole("button",{name:"Account"}));
  return { student, on };
}

describe("ActionsDrawer — active or inactive", () => {
  it("offers an inactive child Set active, never Set inactive", () => {
    const { student, on } = show(false);
    expect(screen.queryByRole("button", { name: "Set inactive" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Set active" }));
    expect(on.onActive).toHaveBeenCalledWith(student);
  });

  it("offers an active child Set inactive, never Set active", () => {
    show(true);
    expect(screen.queryByRole("button", { name: "Set active" })).toBeNull();
    expect(screen.getByRole("button", { name: "Set inactive" })).toBeTruthy();
  });
});
