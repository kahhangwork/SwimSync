
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

const PAIRS = [
  "attendancePayload.ts",
  "attendanceSaveError.ts",
  "creditNoteEmail.ts",
  "attendanceWindow.ts",
  "markableFloor.ts",
].map((f) => ({
  admin: `SwimChapterAdmin/lib/${f}`,
  app: `SwimChapterApp/lib/${f}`,
}));

describe("the admin's attendance-save helpers are byte-identical to the coach app's", () => {
  for (const { admin, app } of PAIRS) {
    it(`${admin} matches ${app}`, () => {
      const a = readFileSync(join(ROOT, admin), "utf8");
      const b = readFileSync(join(ROOT, app), "utf8");
      expect(a.length).toBeGreaterThan(300);
      expect(
        a,
        `${admin} has drifted from ${app}. The admin lesson page and the coach ` +
          `marking screen are two writers of the same table; their save helpers ` +
          `must be one implementation. Copy the coach app's file over this one.`
      ).toBe(b);
    });
  }
});
