import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { AddStudentModal } from "./AddStudentModal";
import type { AddStudentState } from "../domain/useAddStudent";
import type { RosterCandidate } from "../domain/rosterDuplicates";

vi.mock("@/lib/enrolmentStart.rpc", () => ({
  fetchStartBounds: vi.fn(() => Promise.resolve({ data: null, error: { message: "n/a" } })),
  setEnrolmentStart: vi.fn(),
}));
vi.mock("@/lib/supabase", () => ({ supabase: {} }));

const nameHit: RosterCandidate = {
  student_id: "n1", full_name: "Anya Tan", parent_name: null, is_active: true, reason: "name", last_lesson: null,
};
const phoneHit: RosterCandidate = {
  student_id: "p1", full_name: "Ben Lim", parent_name: "Priya", is_active: true, reason: "phone", last_lesson: null,
};

function addState(candidates: RosterCandidate[]): AddStudentState {
  return {
    addOpen: true,
    addName: "Anya Tan",
    setAddName: vi.fn(),
    addDob: "",
    setAddDob: vi.fn(),
    addClassId: "",
    setAddClassId: vi.fn(),
    addPhone: "9123 4567",
    setAddPhone: vi.fn(),
    addEmail: "",
    setAddEmail: vi.fn(),
    addGender: "female",
    setAddGender: vi.fn(),
    addBusy: false,
    addError: null,
    addDupCandidates: candidates,
    addConfirmed: true,
    start: {} as AddStudentState["start"],
    open: vi.fn(),
    close: vi.fn(),
    handleAddStudent: vi.fn(),
  } as unknown as AddStudentState;
}

describe("AddStudentModal — duplicate candidates", () => {
  it("phone hits are listed first, under Same phone number, in a list separate from the same-name hits", () => {
    render(<AddStudentModal add={addState([nameHit, phoneHit])} classOptions={[]} />);
    const phoneHeading = screen.getByText("Same phone number:");
    const nameHeading = screen.getByText("Same name:");
    expect(phoneHeading.compareDocumentPosition(nameHeading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const phoneList = phoneHeading.nextElementSibling as HTMLElement;
    const nameList = nameHeading.nextElementSibling as HTMLElement;
    expect(phoneList.tagName).toBe("UL");
    expect(nameList.tagName).toBe("UL");
    expect(phoneList).not.toBe(nameList);
    expect(within(phoneList).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Ben Lim"),
    ]);
    expect(within(nameList).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Anya Tan"),
    ]);
    expect(screen.getByRole("button", { name: "Add anyway" })).toBeTruthy();
  });
});

it("disables only identical classes and says why", () => {
  render(<AddStudentModal add={addState([])} classOptions={[
    { id: "c1", label: "Squad · Fri 9:00 AM", ambiguous: true },
    { id: "c2", label: "Squad · Fri 9:00 AM", ambiguous: true },
    { id: "c3", label: "Squad · Mon 9:00 AM", ambiguous: false },
  ]} />);
  const options = within(screen.getByRole("combobox", { name: "Class" })).getAllByRole<HTMLOptionElement>("option");
  expect(options.map(o => [o.value, o.disabled])).toEqual([["", false], ["c1", true], ["c2", true], ["c3", false]]);
  expect(screen.getByRole("alert").textContent).toMatch(/identical/);
});
