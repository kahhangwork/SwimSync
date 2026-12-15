import { describe, it, expect } from "vitest";

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ADMIN = join(__dirname, "..");
const ALLOWED: Record<string, string> = {};

function sources(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("who-taught readers", () => {
  it("no app source reads class_rates directly (use class_coach_terms)", () => {
    const offenders = [join(ADMIN, "app"), join(ADMIN, "lib"), join(ADMIN, "components")]
      .flatMap((d) => {
        try {
          return sources(d);
        } catch {
          return [];
        }
      })
      .filter((f) => /\.from\(\s*["'`]class_rates["'`]\s*\)/.test(readFileSync(f, "utf8")))
      .map((f) => relative(ADMIN, f))
      .filter((f) => !(f in ALLOWED));
    expect(offenders).toEqual([]);
  });

  it("the three known readers call class_coach_terms", () => {
    for (const f of [
      "lib/calendarData.ts",
      "app/(admin)/attendance/dao/attendance.repo.ts",
      "app/(admin)/lessons/[classId]/[date]/dao/lessonDetail.repo.ts",
    ]) {
      expect(readFileSync(join(ADMIN, f), "utf8"), f).toMatch(/\.rpc\(\s*"class_coach_terms"/);
    }
  });
});
