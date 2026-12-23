import { describe, it, expect } from "vitest";

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ADMIN = join(__dirname, "..");
const PRICES = "app/(admin)/classes/dao/classPrices.repo.ts";
const ALLOWED: Record<string, string> = { [PRICES]: "reads a class's price history, never who taught it" };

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
    expect(readFileSync(join(ADMIN, PRICES), "utf8")).not.toMatch(/paid_coach_id|\*/);
  });

  it("Attendance resolves teaching assignments in its scoped database query", () => {
    const dao = readFileSync(join(ADMIN, "app/(admin)/attendance/dao/attendancePage.rpc.ts"), "utf8");
    expect(dao).toMatch(/\.rpc\(\s*"attendance_table"/);
    const dir = join(ADMIN, "../supabase/migrations");
    const changes = readdirSync(dir).filter(name => name.endsWith(".sql")).sort().reverse();
    const definition = /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?attendance_table\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\1/i;
    for (const name of changes) {
      const body = readFileSync(join(dir, name), "utf8").match(definition)?.[2];
      if (!body) continue;
      expect(body, name).toMatch(/FROM\s+public\.class_coach_terms\s*\(/i);
      return;
    }
    throw new Error("Missing attendance_table definition");
  });

  it("calendar and lesson detail call class_coach_terms directly", () => {
    for (const f of [
      "lib/calendarData.ts",
      "app/(admin)/lessons/[classId]/[date]/dao/lessonDetail.repo.ts",
    ]) {
      expect(readFileSync(join(ADMIN, f), "utf8"), f).toMatch(/\.rpc\(\s*"class_coach_terms"/);
    }
  });
});
