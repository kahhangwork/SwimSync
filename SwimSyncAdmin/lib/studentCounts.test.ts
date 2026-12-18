import { describe, it, expect } from "vitest";
import {
  inactiveLabel,
  inactiveNote,
  describeLevelRemoval,
} from "./studentCounts";

describe("inactiveNote", () => {
  it("is empty at zero, so the caller needs no conditional", () => {
    expect(inactiveNote(0)).toBe("");
  });

  it("composes onto the caller's own text", () => {
    expect(`4 active${inactiveNote(2)}`).toBe("4 active · 2 inactive");
  });
});

describe("inactiveLabel", () => {
  it("stands alone with no separator, and is empty at zero", () => {
    expect(inactiveLabel(2)).toBe("2 inactive");
    expect(inactiveLabel(0)).toBe("");
  });
});

describe("describeLevelRemoval", () => {
  it("only claims nobody when the level is genuinely empty", () => {
    expect(describeLevelRemoval(0, 0)).toBe("No students are on this level.");
  });

  it("NEVER says nobody when only inactive children hold the level", () => {
    const msg = describeLevelRemoval(0, 2);
    expect(msg).not.toBe("No students are on this level.");
    expect(msg).toContain("2 inactive students");
  });

  it("names inactive children explicitly, because the column reads 0", () => {
    expect(describeLevelRemoval(0, 1)).toContain("1 inactive student");
    expect(describeLevelRemoval(0, 1)).not.toContain("inactive students");
  });

  it("reads plainly when every child on the level is active", () => {
    expect(describeLevelRemoval(4, 0)).toBe(
      "4 students will simply have no level. Nobody is removed from a class, and no history changes."
    );
    expect(describeLevelRemoval(1, 0)).toContain("1 student will");
  });

  it("gives the total AND the inactive share when the level holds both", () => {
    expect(describeLevelRemoval(4, 2)).toContain("6 students (2 of them inactive)");
  });

  it("always promises that nothing else changes", () => {
    for (const [a, i] of [[4, 0], [0, 2], [4, 2], [1, 1]]) {
      expect(describeLevelRemoval(a, i)).toContain("no history changes");
    }
  });
});
