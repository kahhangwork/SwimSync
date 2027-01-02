import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ADMIN = join(__dirname, "..");
const MONEY_AXIS = [
  "app/(admin)/attendance",
  "app/(admin)/wages",
  "app/(admin)/accounting",
  "lib/lessonAttribution.ts",
];

const ACCESS_AXIS_READS: [string, RegExp][] = [
  ["a classes embed naming coach_id or coaches", /classes(?:!inner)?\s*\([^)]*\b(?:coach_id|coaches)\b/],
  ["a classes select naming coach_id", /\.from\(\s*["'`]classes["'`]\s*\)\s*\.select\(\s*["'`][^"'`]*\bcoach_id\b/],
];

function sources(p: string, out: string[] = []): string[] {
  if (statSync(p).isFile()) {
    if (/\.(ts|tsx)$/.test(p) && !/\.test\.(ts|tsx)$/.test(p)) out.push(p);
    return out;
  }
  for (const name of readdirSync(p)) sources(join(p, name), out);
  return out;
}

const files = MONEY_AXIS.flatMap((p) => sources(join(ADMIN, p)));

describe("money follows paid_coach_id, never classes.coach_id (§7.152)", () => {
  it("scans real files", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(ACCESS_AXIS_READS)("no money-axis module reads the access axis: %s", (_what, re) => {
    const offenders = files.filter((f) => re.test(readFileSync(f, "utf8"))).map((f) => relative(ADMIN, f));
    expect(offenders).toEqual([]);
  });

  it("the patterns catch the pre-f2fd7bcf Attendance read", () => {
    const before =
      '"id, status, students!inner(id, full_name), lesson_sessions!inner(session_date, classes!inner(id, title, coaches(id, profiles(full_name))))"';
    expect(ACCESS_AXIS_READS[0][1].test(before)).toBe(true);
    expect(ACCESS_AXIS_READS[1][1].test('supabase.from("classes").select("id, title, coach_id")')).toBe(true);
  });
});
