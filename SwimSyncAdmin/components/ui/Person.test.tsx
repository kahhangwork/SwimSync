import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import postcss from "postcss";
import tailwind from "tailwindcss";
import { INITIALS_COLOURS, initialsColour } from "@/lib/classColours";
import { Person } from "./Person";

const disc = (name: string, muted?: boolean) =>
  render(<Person name={name} muted={muted} />).container.querySelector<HTMLElement>("[data-initials]")!;

describe("Person", () => {
  it("a cell reads the same with and without it", () => {
    const before = render(<p>Tan Wei Ling (parent)</p>).container.textContent;
    const after = render(<p><Person name="Tan Wei Ling" /> (parent)</p>).container.textContent;
    expect(after).toBe(before);
  });

  it("hides the initials from screen readers and draws them from the attribute", async () => {
    const d = disc("Tan Wei Ling");
    expect(d.getAttribute("aria-hidden")).toBe("true");
    const { css } = await postcss([tailwind({ content: [{ raw: d.className }] })]).process("@tailwind utilities", { from: undefined });
    expect(css).toContain("content: attr(data-initials)");
  });

  it.each([
    ["Tan Wei Ling", "TW"],
    ["emma", "E"],
    ["  Élodie  (Mei) ", "ÉM"],
    ["陈伟", "陈"],
    ["—", ""],
    ["", ""],
  ])("%j has the initials %j", (name, initials) => {
    expect(disc(name).dataset.initials).toBe(initials);
  });

  it("gives a repeated name with a birthday or an ID beside it the same disc as the plain name", () => {
    const plain = disc("Ava");
    for (const label of ["Ava · born 3 May 2019", "Ava · no birthday · 1111", "Ava · 1111"]) {
      expect(disc(label).dataset.initials).toBe("A");
      expect(disc(label).className).toBe(plain.className);
    }
  });

  it("keeps the disc on the name's line, in the colour its name fixes", () => {
    const d = disc("Marcus Lee");
    expect(d.className).toContain(initialsColour("Marcus Lee"));
    expect(d.className).toMatch(/\binline-flex h-7\b/);
    expect(d.nextSibling!.nodeType).toBe(Node.TEXT_NODE);
  });

  it("is grey for a disabled person", () => {
    const d = disc("Marcus Lee", true);
    expect(d.className).toContain("bg-selected");
    for (const colour of INITIALS_COLOURS) expect(d.className).not.toContain(colour);
    expect(d.parentElement!.className).toBe("text-ink-muted");
  });
});
