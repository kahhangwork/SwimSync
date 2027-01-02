
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

const COPIES = [
  "SwimChapterAdmin/lib/studentStatus.ts",
  "SwimChapterApp/lib/studentStatus.ts",
];

describe("studentStatus.ts is byte-identical across both copies", () => {
  const [reference, ...others] = COPIES;
  const referenceText = readFileSync(join(ROOT, reference), "utf8");

  for (const copy of others) {
    it(`${copy} matches ${reference}`, () => {
      const text = readFileSync(join(ROOT, copy), "utf8");
      expect(
        text,
        `${copy} has drifted from ${reference}. This file owns the only write ` +
          `path a COACH has to enrolments, and since Wave 2 removeFromClass() ` +
          `must name a class. Copy the corrected version over both; do not ` +
          `patch them independently.`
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
