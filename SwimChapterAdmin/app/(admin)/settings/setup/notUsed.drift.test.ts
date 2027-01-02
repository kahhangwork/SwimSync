import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const ROOT = join(__dirname, "../../../../..");
const SKIP = new Set(["node_modules", ".next", ".expo", "dist"]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (SKIP.has(name)) return [];
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && name !== "database.types.ts" ? [path] : [];
  });
}

it("only the setup checklist reads the not-used choice, never a page, billing or the app", () => {
  const files = ["SwimChapterAdmin", "SwimChapterApp", "supabase/functions"].flatMap((dir) => sources(join(ROOT, dir)));
  expect(files.length).toBeGreaterThan(500);
  const readers = files.filter((f) => readFileSync(f, "utf8").includes("setup_not_used")).map((f) => relative(ROOT, f));
  expect(readers.sort()).toEqual([
    "SwimChapterAdmin/app/(admin)/settings/setup/dao/setup.repo.ts",
    "SwimChapterAdmin/app/(admin)/settings/setup/domain/setupSteps.ts",
  ]);
});
