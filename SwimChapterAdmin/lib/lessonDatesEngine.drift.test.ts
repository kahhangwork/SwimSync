import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..", "..");

const bodyOf = (path: string): string => {
  const src = readFileSync(join(ROOT, path), "utf8");
  const found = /export function expectedLessonDates\([^)]*\): string\[\] \{\n([\s\S]*?)\n\}/.exec(src);
  if (!found) throw new Error(`${path} no longer declares expectedLessonDates()`);
  return found[1];
};

describe("expectedLessonDates() derives the same dates in the apps and in the billing engine", () => {
  it("has the same body in the admin and in generate-invoices/dates.ts", () => {
    const engine = bodyOf("supabase/functions/generate-invoices/dates.ts");
    expect(engine).toContain("dates.push(");
    expect(
      engine,
      "the engine and the screens must expect the same lessons, or a month blocks on a date no one can see"
    ).toBe(bodyOf("SwimChapterAdmin/lib/lessonDates.ts"));
  });
});
