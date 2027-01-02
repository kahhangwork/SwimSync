
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

const COPIES = [
  "SwimChapterAdmin/lib/attendanceCompleteness.ts",
  "SwimChapterApp/lib/attendanceCompleteness.ts",
  "supabase/functions/generate-invoices/attendanceCompleteness.ts",
];

describe("attendanceCompleteness.ts is byte-identical across all three copies", () => {
  const [reference, ...others] = COPIES;
  const referenceText = readFileSync(join(ROOT, reference), "utf8");

  for (const copy of others) {
    it(`${copy} matches ${reference}`, () => {
      const text = readFileSync(join(ROOT, copy), "utf8");
      expect(
        text,
        `${copy} has drifted from ${reference}. This file decides whether ` +
          `invoices may be generated — three copies that disagree is one ` +
          `implementation and two liabilities (§7.18). Copy the corrected ` +
          `version over all three; do not patch them independently.`
      ).toBe(referenceText);
    });
  }

  it("is actually reading three distinct, non-empty files", () => {
    expect(new Set(COPIES).size).toBe(3);
    for (const copy of COPIES) {
      expect(readFileSync(join(ROOT, copy), "utf8").length).toBeGreaterThan(500);
    }
  });
});
