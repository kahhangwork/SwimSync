import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StudentCount } from "./StudentCount";

const totals = { active: 3, inactive: 1, all: 4 };
const filters = { statusFilter: "Active", search: "", lowOnly: false, unclaimedOnly: false, missedOnly: false };
const base: ComponentProps<typeof StudentCount> = { totals, shown: 3, failed: false, filters };
const text = () => screen.getByTestId("list-count").textContent;

describe("StudentCount", () => {
  it.each([
    ["Active", 3, "Total active students: 3"],
    ["All", 4, "Total students: 4"],
    ["Inactive", 1, "Total inactive students: 1"],
    ["Assigned", 2, "Showing 2 of 3 active students"],
    ["Unassigned", 1, "Showing 1 of 3 active students"],
  ])("%s", (statusFilter, shown, expected) => {
    render(<StudentCount {...base} shown={shown} filters={{ ...filters, statusFilter }} />);
    expect(text()).toBe(expected);
  });

  it("says how many of everyone a search finds", () => {
    render(<StudentCount {...base} shown={1} filters={{ ...filters, search: "lim" }} />);
    expect(text()).toBe("Showing 1 of 3 active students");
  });

  it("gives no total when the list or either count failed to load", () => {
    const { rerender } = render(<StudentCount {...base} failed />);
    expect(screen.queryByTestId("list-count")).toBeNull();
    rerender(<StudentCount {...base} totals={null} />);
    expect(screen.queryByTestId("list-count")).toBeNull();
  });
});
