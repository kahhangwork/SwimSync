import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { EmptyState } from "./EmptyState";

describe("EmptyState", () => {
  it("the page reads the same with and without the drawing", () => {
    const { container } = render(<EmptyState title="No classes found." />);
    expect(container.textContent).toBe("No classes found.");
    expect(container.querySelector("svg")!.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("p")).toHaveLength(1);
  });

  it("adds the hint and the action after the sentence", () => {
    const { container } = render(
      <EmptyState title="No families yet." hint="Share your join code." action={<button type="button">Show join code</button>} />,
    );
    expect(container.textContent).toBe("No families yet.Share your join code.Show join code");
    expect(screen.getByRole("button", { name: "Show join code" })).toBeTruthy();
  });
});
