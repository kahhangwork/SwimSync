import { describe, it, expect, vi } from "vitest";
import { renderHook, act, render, screen } from "@testing-library/react";

// "Remove" on the class roster drawer (2026-12-11).
//   • Remove closes THIS class's enrolment — the class id is passed, never dropped;
//   • the dialog says when the child returns to Unassigned;
//   • a refusal is shown, and the dialog stays open.

const { rpc } = vi.hoisted(() => ({
  rpc: { removeFromClass: vi.fn() },
}));
vi.mock("../dao/classes.rpc", () => rpc);

import { useRemoveFromClass } from "../domain/useRemoveFromClass";
import { RemoveFromClassModal } from "./RemoveFromClassModal";

const target = {
  studentId: "s1",
  fullName: "Kai",
  classId: "c1",
  classTitle: "Sun 9am",
  otherClasses: 0,
};

function setup(t = target) {
  const onDone = vi.fn();
  const h = renderHook(() => useRemoveFromClass(onDone));
  act(() => h.result.current.open(t));
  return { ...h, onDone };
}

describe("RemoveFromClassModal", () => {
  it("Remove closes this class's enrolment, then refreshes the roster", async () => {
    rpc.removeFromClass.mockResolvedValueOnce({});
    const { result, onDone } = setup();
    await act(() => result.current.confirm());
    expect(rpc.removeFromClass).toHaveBeenLastCalledWith("s1", "c1");
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(result.current.target).toBeNull();
  });

  it("a refusal is shown and the dialog stays open", async () => {
    rpc.removeFromClass.mockResolvedValueOnce({ error: "not allowed" });
    const { result, onDone } = setup();
    await act(() => result.current.confirm());
    expect(onDone).not.toHaveBeenCalled();
    expect(result.current.target).not.toBeNull();
    render(<RemoveFromClassModal r={result.current} />);
    expect(screen.getByRole("alert").textContent).toContain("not allowed");
  });

  it("says when this is their only class", () => {
    const { result } = setup();
    render(<RemoveFromClassModal r={result.current} />);
    expect(screen.getByText(/return to Unassigned/)).toBeTruthy();
  });

  it("says other classes are untouched when they have some", () => {
    const { result } = setup({ ...target, otherClasses: 1 });
    render(<RemoveFromClassModal r={result.current} />);
    expect(screen.getByText(/other classes are untouched/)).toBeTruthy();
  });
});
