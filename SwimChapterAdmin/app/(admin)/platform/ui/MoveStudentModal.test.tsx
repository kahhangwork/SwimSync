import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MoveStudentModal } from "./MoveStudentModal";
import type { PendingMove } from "../types";

const MOVE: PendingMove = {
  studentId: "s1",
  tenantId: "new",
  studentName: "Kim",
  oldTenantName: "Old Swim",
  newTenantName: "New Swim",
  classTitles: ["Sun 9am"],
  credit: 15,
  strandedCredit: 15,
  checkFailed: false,
  shown: { from_tenant_id: "old", enrolment_ids: ["e1"], credit: 15, stranded_credit: 15 },
};

function setup(over: Partial<PendingMove> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<MoveStudentModal pendingMove={{ ...MOVE, ...over }} onConfirm={onConfirm} onCancel={onCancel} />);
  return { onConfirm, onCancel };
}

describe("MoveStudentModal", () => {
  it("closing the advisory with the dialog's own dismiss cancels and moves nothing", () => {
    const { onConfirm, onCancel } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("the Cancel button cancels and moves nothing", () => {
    const { onConfirm, onCancel } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Move anyway confirms the pending student and destination", () => {
    const { onConfirm } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Move anyway" }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ studentId: "s1", tenantId: "new", shown: MOVE.shown }));
  });

  it("a credit that could not be read still warns, naming the old business", () => {
    setup({ checkFailed: true, credit: 0, strandedCredit: 0 });
    expect(screen.getByText(/check whether/)).toBeTruthy();
    expect(screen.getByText("Old Swim", { selector: "strong" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move anyway" })).toBeTruthy();
  });

  it("a known credit states the amount", () => {
    setup();
    expect(screen.getByText("S$15.00")).toBeTruthy();
  });

  it("with no credit it names the child, the new business and the enrolment that closes", () => {
    const { onConfirm } = setup({ credit: 0, strandedCredit: 0, classTitles: ["Sun 9am", "Wed 5pm"] });
    expect(screen.getByRole("heading", { name: "Move Kim?" })).toBeTruthy();
    expect(screen.getByText(/moves from/).textContent).toBe(
      "Kim moves from Old Swim to New Swim. Their enrolment in Sun 9am, Wed 5pm closes."
    );
    expect(screen.queryByText(/credit/i)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Move child" }));
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ studentId: "s1", tenantId: "new", shown: MOVE.shown }));
  });

  const creditText = () => screen.getByText(/in credit at/).textContent;

  it("all of it stranded: says what can still use it, then that the rest is unspendable", () => {
    setup();
    expect(creditText()).toContain("Once the child is moved, it can only pay invoices still to come for lessons they already took there. Whatever is left after those becomes unspendable.");
    expect(screen.getByRole("heading", { name: "Credit stays with the old business" })).toBeTruthy();
  });

  it("every parent keeps another child there: an ordinary confirm, and the credit is not called unspendable", () => {
    setup({ strandedCredit: 0 });
    expect(creditText()).toBe(
      "Kim's family holds S$15.00 in credit at Old Swim. Credit never moves between businesses (PRD §5.6), so it stays there for the family's other children."
    );
    expect(screen.getByRole("heading", { name: "Move Kim?" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move child" })).toBeTruthy();
  });

  it("only one parent keeps another child there: names the part that is stranded", () => {
    setup({ strandedCredit: 5 });
    expect(creditText()).toContain("Once the child is moved, S$5.00 of it can only pay invoices still to come for lessons they already took there.");
    expect(screen.getByRole("button", { name: "Move anyway" })).toBeTruthy();
  });

  it("a credit warning still names the enrolment that closes", () => {
    setup();
    expect(screen.getByText(/moves from/).textContent).toContain("Their enrolment in Sun 9am closes.");
  });

  it("a child in no class is told apart from classes that could not be read", () => {
    setup({ credit: 0, strandedCredit: 0, classTitles: [] });
    expect(screen.getByText(/not enrolled in any class/)).toBeTruthy();
    cleanup();
    setup({ credit: 0, strandedCredit: 0, classTitles: null });
    expect(screen.getByText(/check which classes they are in/)).toBeTruthy();
    expect(screen.queryByText(/not enrolled in any class/)).toBeNull();
  });
});
