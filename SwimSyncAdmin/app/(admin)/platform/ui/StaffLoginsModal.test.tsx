import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StaffLoginsModal } from "./StaffLoginsModal";
import type { StaffLogin } from "@/lib/staffLogins";

const person = (over: Partial<StaffLogin>): StaffLogin => ({
  id: "a", email: "a@alpha.test", name: "Ann", expected: "blocked", actual: "blocked", verified: true,
  adminDisabled: false, coach: "active", ...over,
});

function setup(over: Partial<Parameters<typeof StaffLoginsModal>[0]> = {}) {
  const props = {
    target: { tenantId: "t1", tenantName: "Alpha Swim" },
    rows: [] as StaffLogin[],
    total: null,
    busy: false,
    fixing: false,
    error: null,
    unfinished: false,
    onFix: vi.fn(),
    onCheck: vi.fn(),
    onClose: vi.fn(),
    ...over,
  };
  render(<StaffLoginsModal {...props} />);
  return props;
}

describe("StaffLoginsModal", () => {
  it("lists who needs attention first, with the reason, then who is verified", () => {
    setup({
      total: 4,
      rows: [
        person({}),
        person({ id: "b", name: "Ben", actual: "allowed", verified: false }),
        person({ id: "c", name: "Cat", expected: "allowed", verified: false }),
        person({ id: "d", name: "Dan", actual: null, verified: false }),
      ],
    });
    expect(screen.getByRole("status").textContent).toBe("1 of 4 staff logins verified.");
    const lines = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(lines[0]).toMatch(/Ben.*Can still sign in.*Needs attention/);
    expect(lines[1]).toMatch(/Cat.*Still blocked.*Needs attention/);
    expect(lines[2]).toMatch(/Dan.*could not be confirmed.*Needs attention/);
    expect(lines[3]).toMatch(/Ann.*Blocked$/);
  });

  it("offers a fix only when something is wrong", () => {
    setup({ total: 1, rows: [person({})] });
    expect(screen.queryByRole("button", { name: /fix logins/i })).toBeNull();
  });

  it("Fix logins and Check again do what they say", () => {
    const props = setup({ total: 1, rows: [person({ verified: false, actual: null })] });
    fireEvent.click(screen.getByRole("button", { name: "Fix logins" }));
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(props.onFix).toHaveBeenCalledTimes(1);
    expect(props.onCheck).toHaveBeenCalledTimes(1);
  });

  it("an interrupted run shows the error and offers to continue", () => {
    setup({ total: 9, rows: [person({})], unfinished: true, error: "Connection lost" });
    expect(screen.getByRole("alert").textContent).toBe("Connection lost");
    expect(screen.getByRole("button", { name: "Continue and fix logins" })).toBeTruthy();
  });

  it("cannot be closed while logins are being updated", () => {
    const props = setup({ total: 9, rows: [person({})], unfinished: true, busy: true, fixing: true });
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(props.onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toMatch(/Keep this open/);
  });

  it("while running it shows progress and offers no second run", () => {
    setup({ total: 9, rows: [person({})], unfinished: true, busy: true });
    expect(screen.getByRole("status").textContent).toBe("Checking staff logins… 1 of 9 staff logins verified.");
    expect(screen.queryByRole("button", { name: /fix logins/i })).toBeNull();
    expect((screen.getByRole("button", { name: "Check again" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
