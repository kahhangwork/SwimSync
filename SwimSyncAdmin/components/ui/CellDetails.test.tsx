import { describe, it, expect } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CellInfo, ClippedText, FirstOfMany, NameStack } from "./CellDetails";

const panel = () => document.querySelector("[data-cell-details]");

describe("CellInfo", () => {
  it("opens on click, closes on Escape and on a press outside", () => {
    render(<CellInfo about="Ann" lines={["one", "two"]} />);
    const b = screen.getByRole("button", { name: "Details: Ann" });
    expect(panel()).toBeNull();
    fireEvent.click(b);
    expect([...panel()!.children].map((c) => c.textContent)).toEqual(["one", "two"]);
    expect(b.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(panel()).toBeNull();
    fireEvent.click(b);
    fireEvent.mouseDown(document.body);
    expect(panel()).toBeNull();
  });

  it("is absent when there is nothing to say", () => {
    render(<CellInfo about="Ann" lines={[]} />);
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("FirstOfMany", () => {
  it("shows the first and counts the rest, which open on click", () => {
    render(<FirstOfMany items={["a", "b", "c"]} about="classes" />);
    expect(document.body.textContent).toBe("a+2 more");
    fireEvent.click(screen.getByRole("button", { name: "+2 more classes" }));
    expect([...panel()!.children].map((c) => c.textContent)).toEqual(["b", "c"]);
  });

  it("one item has no button; none is a dash", () => {
    const { rerender } = render(<FirstOfMany items={["a"]} about="x" />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<FirstOfMany items={[]} about="x" />);
    expect(document.body.textContent).toBe("—");
  });
});

describe("ClippedText", () => {
  it("clips only past the limit, and the full text is one click away", () => {
    const { rerender } = render(<ClippedText text="12345" max={5} about="note" />);
    expect(document.body.textContent).toBe("12345");
    rerender(<ClippedText text="123456" max={5} about="note" />);
    expect(document.body.textContent).toBe("1234…");
    fireEvent.click(screen.getByRole("button", { name: "Details: note" }));
    expect(panel()!.textContent).toBe("123456");
  });

  it("no text is a dash", () => {
    render(<ClippedText text={null} max={5} about="note" />);
    expect(document.body.textContent).toBe("—");
  });
});

describe("NameStack", () => {
  it("gives each name its own line, and none a dash", () => {
    const { container, rerender } = render(<NameStack names={["Ann", "Bo"]} />);
    expect([...container.children].map((c) => c.textContent)).toEqual(["Ann", "Bo"]);
    rerender(<NameStack names={[]} />);
    expect(container.textContent).toBe("—");
  });
});
