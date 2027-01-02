
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

const COPIES = [
  "SwimChapterAdmin/lib/skillProgress.ts",
  "SwimChapterApp/lib/skillProgress.ts",
];

describe("skillProgress.ts is byte-identical across both copies", () => {
  const [reference, ...others] = COPIES;
  const referenceText = readFileSync(join(ROOT, reference), "utf8");

  for (const copy of others) {
    it(`${copy} matches ${reference}`, () => {
      const text = readFileSync(join(ROOT, copy), "utf8");
      expect(
        text,
        `${copy} has drifted from ${reference}. This file decides when a skill ` +
          `counts as "done" — the admin panel promotes a child to the next ` +
          `level off that answer, and the coach app renders it. Nothing on the ` +
          `server reconciles a disagreement. Copy the corrected version over ` +
          `both; do not patch them independently.`
      ).toBe(referenceText);
    });
  }

  it("is actually reading two distinct, non-empty files", () => {
    expect(new Set(COPIES).size).toBe(2);
    for (const copy of COPIES) {
      expect(readFileSync(join(ROOT, copy), "utf8").length).toBeGreaterThan(500);
    }
  });
});
