import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { NEUTRAL_COLOUR, colourFor } from "@/lib/classColours";
import { ClassName } from "./ClassName";

describe("ClassName", () => {
  it("a cell reads the same with and without it", () => {
    const before = render(<p>Joining Dolphins A</p>).container.textContent;
    const after = render(<p>Joining <ClassName title="Dolphins A" colour="rose" /></p>).container.textContent;
    expect(after).toBe(before);
  });

  it.each([["rose", colourFor("rose").dot], [null, NEUTRAL_COLOUR.dot], [undefined, NEUTRAL_COLOUR.dot]])(
    "colour %s draws a hidden dot",
    (colour, dot) => {
      const { container } = render(<ClassName title="Dolphins A" colour={colour} />);
      expect(container.querySelector("[aria-hidden=true]")!.className).toContain(dot);
    },
  );

  it.each([["sky", "Sky"], [null, "No colour"], [undefined, null]])("on hover, colour %s is named %s", (colour, name) => {
    const { container } = render(<ClassName title="Dolphins A" colour={colour} />);
    expect(container.querySelector("[aria-hidden=true]")!.getAttribute("title")).toBe(name);
  });

  it("leaves the title as bare text, so its cell still decides how a long one wraps or clips", () => {
    const { container } = render(<ClassName title={"Dolphins ".repeat(20)} colour="rose" />);
    expect([...container.childNodes].map((n) => n.nodeType)).toEqual([Node.ELEMENT_NODE, Node.TEXT_NODE]);
    expect(container.firstElementChild!.className).toMatch(/\binline-block\b/);
  });
});
