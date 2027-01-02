import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ListCount } from "./ListCount";

const text = () => screen.getByTestId("list-count").textContent;

describe("ListCount", () => {
  it("names the total, then says how many of it a filter leaves", () => {
    const { rerender } = render(<ListCount noun="active students" total={24} shown={24} />);
    expect(text()).toBe("Total active students: 24");
    rerender(<ListCount noun="active students" total={24} shown={2} narrowed />);
    expect(text()).toBe("Showing 2 of 24 active students");
  });

  it("shows nothing until the total is known", () => {
    render(<ListCount noun="students" total={undefined} shown={0} />);
    expect(screen.queryByTestId("list-count")).toBeNull();
  });
});
