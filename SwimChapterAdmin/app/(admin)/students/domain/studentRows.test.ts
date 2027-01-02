import { describe, it, expect } from "vitest";
import { isUnclaimed, statusLabel } from "./studentRows";

describe("statusLabel", () => {
  it("puts activity before assignment", () => {
    expect(statusLabel({ is_active: false, assignment_status: "assigned" })).toBe("Inactive");
    expect(statusLabel({ is_active: true, assignment_status: "assigned" })).toBe("Assigned");
    expect(statusLabel({ is_active: true, assignment_status: "unassigned" })).toBe("Unassigned");
  });
});

it("a child is unclaimed only while no parent is linked", () => {
  expect(isUnclaimed({ parent_id: null })).toBe(true);
  expect(isUnclaimed({ parent_id: "p1" })).toBe(false);
});
