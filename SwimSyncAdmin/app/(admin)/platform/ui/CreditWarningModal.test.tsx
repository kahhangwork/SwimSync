import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CreditWarningModal } from "./CreditWarningModal";

const MOVE = {
  studentId: "s1",
  tenantId: "new",
  studentName: "Kim",
  oldTenantName: "Old Swim",
  credit: 15,
  checkFailed: false,
};

function setup(over: Partial<typeof MOVE> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(<CreditWarningModal pendingMove={{ ...MOVE, ...over }} onConfirm={onConfirm} onCancel={onCancel} />);
  return { onConfirm, onCancel };
}

describe("CreditWarningModal", () => {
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
    expect(onConfirm).toHaveBeenCalledWith("s1", "new");
  });

  it("a credit that could not be read still warns, naming the old business", () => {
    setup({ checkFailed: true, credit: 0 });
    expect(screen.getByText(/check whether/)).toBeTruthy();
    expect(screen.getByText("Old Swim")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Move anyway" })).toBeTruthy();
  });

  it("a known credit states the amount", () => {
    setup();
    expect(screen.getByText("S$15.00")).toBeTruthy();
  });
});
