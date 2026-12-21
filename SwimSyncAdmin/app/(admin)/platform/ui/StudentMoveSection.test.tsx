import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StudentMoveSection } from "./StudentMoveSection";
import type { StudentRow, TenantRow } from "../types";

const TENANTS = [
  { tenant_id: "old", display_name: "Old Swim" },
  { tenant_id: "new", display_name: "New Swim" },
] as TenantRow[];
const KID: StudentRow = { id: "s1", full_name: "Kim", tenant_id: "old", assignment_status: "assigned", is_active: true };

function props(moveNonce: number, onMove = vi.fn()) {
  return {
    tenants: TENANTS,
    students: [KID],
    covMap: new Map(),
    moving: null,
    confirming: false,
    moveNonce,
    search: "Kim",
    setSearch: vi.fn(),
    message: null,
    onSearch: vi.fn(),
    onMove,
  };
}

describe("StudentMoveSection picker", () => {
  it("choosing a business calls onMove, and bumping moveNonce returns the picker to Choose…", () => {
    const onMove = vi.fn();
    const { rerender } = render(<StudentMoveSection {...props(0, onMove)} />);
    const picker = () => screen.getByRole("combobox") as HTMLSelectElement;
    fireEvent.change(picker(), { target: { value: "new" } });
    expect(onMove).toHaveBeenCalledWith("s1", "new");
    expect(picker().value).toBe("new");
    rerender(<StudentMoveSection {...props(1, onMove)} />);
    expect(picker().value).toBe("");
    expect(picker().selectedOptions[0].textContent).toBe("Choose…");
  });

  it("while one child is being checked, confirmed or moved, every child's picker is locked", () => {
    const other: StudentRow = { ...KID, id: "s2", full_name: "Lee" };
    const locked = () => (screen.getAllByRole("combobox") as HTMLSelectElement[]).map((p) => p.disabled);
    const { rerender } = render(<StudentMoveSection {...props(0)} students={[KID, other]} moving="s1" />);
    expect(locked()).toEqual([true, true]);
    rerender(<StudentMoveSection {...props(0)} students={[KID, other]} confirming />);
    expect(locked()).toEqual([true, true]);
    rerender(<StudentMoveSection {...props(0)} students={[KID, other]} />);
    expect(locked()).toEqual([false, false]);
  });

  it("the picker never offers the business the child is already with", () => {
    render(<StudentMoveSection {...props(0)} />);
    const names = Array.from((screen.getByRole("combobox") as HTMLSelectElement).options).map((o) => o.textContent);
    expect(names).toEqual(["Choose…", "New Swim"]);
  });
});

it("targets the chosen namesake beyond the first page by ID", async () => {
  const students = Array.from({ length: 51 }, (_, i) => ({ ...KID, id: "s" + String(i).padStart(2, "0") }));
  const onMove = vi.fn();
  render(<StudentMoveSection {...props(0, onMove)} students={students} />);
  const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  expect(screen.getByText("1–50 of 51")).toBeTruthy();
  click("Filters");
  fireEvent.click(await screen.findByRole("checkbox", { name: /Kim.*s50/ }));
  click("Apply");
  expect(screen.getAllByRole("row")).toHaveLength(2);
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "new" } });
  expect(onMove.mock.calls).toEqual([["s50", "new"]]);
});
