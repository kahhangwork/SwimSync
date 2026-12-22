import { describe, it, expect } from "vitest";
import {
  CLASS_COLOURS,
  INITIALS_COLOURS,
  NEUTRAL_COLOUR,
  colourFor,
  initialsColour,
  isKnownColourKey,
} from "./classColours";

describe("CLASS_COLOURS palette", () => {
  it("has twelve distinct keys that satisfy the DB CHECK (^[a-z]{3,12}$)", () => {
    expect(CLASS_COLOURS).toHaveLength(12);
    const keys = CLASS_COLOURS.map((c) => c.key);
    expect(new Set(keys).size).toBe(12);
    for (const k of keys) expect(k).toMatch(/^[a-z]{3,12}$/);
  });

  it("gives every swatch a background, a border and a text class", () => {
    for (const c of [...CLASS_COLOURS, NEUTRAL_COLOUR]) {
      expect(c.card).toMatch(/\bbg-[a-z]+-\d+\b/);
      expect(c.card).toMatch(/\bborder-[a-z]+-\d+\b/);
      expect(c.card).toMatch(/\btext-[a-z]+-\d+\b/);
      expect(c.dot).toMatch(/^bg-[a-z]+-\d+$/);
      expect(c.ring).toMatch(/^ring-[a-z]+-\d+$/);
      expect(c.label.length).toBeGreaterThan(0);
    }
  });

  it("never uses a text shade lighter than 800 on a 100 background (readability)", () => {
    for (const c of CLASS_COLOURS) {
      const text = /\btext-[a-z]+-(\d+)\b/.exec(c.card)![1];
      expect(Number(text)).toBeGreaterThanOrEqual(800);
      expect(c.card).toMatch(/\bbg-[a-z]+-100\b/);
    }
  });
});

describe("colourFor", () => {
  it("resolves a known key", () => {
    expect(colourFor("rose").key).toBe("rose");
  });

  it("falls back to NEUTRAL for null, undefined, empty and unknown keys — never undefined", () => {
    expect(colourFor(null)).toBe(NEUTRAL_COLOUR);
    expect(colourFor(undefined)).toBe(NEUTRAL_COLOUR);
    expect(colourFor("")).toBe(NEUTRAL_COLOUR);
    expect(colourFor("retired-palette-key")).toBe(NEUTRAL_COLOUR);
  });

  it("isKnownColourKey mirrors the palette", () => {
    expect(isKnownColourKey("sky")).toBe(true);
    expect(isKnownColourKey("neutral")).toBe(false);
    expect(isKnownColourKey("#ff0000")).toBe(false);
  });
});

describe("CLASS_COLOURS after the UI restyle (RISK 9)", () => {
  it("every swatch's card and dot are distinct — no two classes look alike", () => {
    expect(new Set(CLASS_COLOURS.map((c) => c.card)).size).toBe(CLASS_COLOURS.length);
    expect(new Set(CLASS_COLOURS.map((c) => c.dot)).size).toBe(CLASS_COLOURS.length);
  });

  it("every key stored on production resolves to a real (non-neutral) swatch", () => {
    for (const key of ["lime", "sky", "violet"]) {
      expect(colourFor(key)).not.toBe(NEUTRAL_COLOUR);
    }
  });
});

describe("§7.364 — class colour keys are tenant data in classes.colour", () => {
  it("the key set is frozen: renaming or removing a key needs a migration that rewrites the rows first", () => {
    expect(CLASS_COLOURS.map((c) => c.key)).toEqual([
      "sky", "blue", "indigo", "violet", "fuchsia", "rose",
      "orange", "amber", "lime", "emerald", "teal", "cyan",
    ]);
    expect(NEUTRAL_COLOUR.key).toBe("neutral");
  });
});

describe("initialsColour", () => {
  it("fixes one readable colour per name, and uses them all", () => {
    expect(initialsColour("Tan Wei Ling")).toBe(initialsColour("Tan Wei Ling"));
    expect(new Set(["a", "b", "c", "d", "e", "f"].map(initialsColour))).toEqual(new Set(INITIALS_COLOURS));
    for (const colour of [...INITIALS_COLOURS, initialsColour("")]) expect(colour).toMatch(/^bg-([a-z]+)-100 text-\1-900$/);
  });
});
