import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
const FILTER = /\.(ilike|like|eq|neq|gt|gte|lt|lte|in|is|filter|not|contains)\(\s*["'`]([a-z_]+(?:\.[a-z_]+)+)["'`]/g;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const sites = [join(ROOT, "app"), join(ROOT, "lib"), join(ROOT, "components")].flatMap(sources).flatMap((file) => {
  const src = readFileSync(file, "utf8");
  return [...src.matchAll(FILTER)].map((m) => ({
    where: `${relative(ROOT, file)}: .${m[1]}("${m[2]}")`,
    embeds: m[2].split(".").slice(0, -1),
    src,
  }));
});

describe("a filter on an embedded column inner-joins every embed on its path (§7.216)", () => {
  it("finds the search sites it guards", () => {
    expect(sites.map(site => site.where)).toEqual(expect.arrayContaining([
      'app/(admin)/platform/dao/platform.repo.ts: .eq("students.tenant_id")',
      'app/(admin)/platform/dao/platform.repo.ts: .eq("students.is_active")',
      'app/(admin)/holidays/dao/holidays.repo.ts: .eq("lesson_sessions.classes.tenant_id")',
      'app/(admin)/students/dao/students.repo.ts: .ilike("parent_students.parents.profiles.full_name")',
    ]));
  });

  it.each(sites.map((s) => [s.where, s] as const))("%s", (_where, s) => {
    const plain = s.embeds.filter((e) => !s.src.includes(`${e}!inner(`));
    expect(
      plain,
      `a filter through a plain (left) embed returns every parent row with a null embed — make ${plain.join(", ")} !inner while filtering`
    ).toEqual([]);
  });
});
