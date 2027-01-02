import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const REPO = join(__dirname, "..", "..");
const DATA_ONLY_RPC = /const\s*\{\s*data(?:\s*:\s*(\w+))?\s*\}\s*=\s*await\s+[\w.()]+\s*\.rpc\(\s*["'`](\w+)["'`]/g;
const DISPLAY_ONLY = new Set(["SwimChapterAdmin/app/(admin)/attendance/dao/attendance.repo.ts:student_package_coverage"]);

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return ["node_modules", ".next", "bench", ".expo"].includes(name) ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const sites = ["SwimChapterAdmin", "SwimChapterApp", "supabase/functions"]
  .flatMap((d) => sources(join(REPO, d)))
  .flatMap((file) => {
    const src = readFileSync(file, "utf8");
    const rel = relative(REPO, file);
    return [...src.matchAll(DATA_ONLY_RPC)]
      .filter((m) => !src.slice(Math.max(0, src.lastIndexOf("\n", m.index!)), m.index!).includes("*"))
      .map((m) => ({ rel, binding: m[1] ?? "data", fn: m[2], src }))
      .filter((s) => !DISPLAY_ONLY.has(`${s.rel}:${s.fn}`));
  });

describe("an RPC whose error is discarded fails CLOSED (§7.172)", () => {
  it("finds the gates it guards", () => {
    expect(sites.length).toBeGreaterThanOrEqual(6);
  });

  it.each(sites.map((s) => [`${s.rel}: ${s.binding} = rpc("${s.fn}")`, s] as const))("%s", (_name, s) => {
    expect(
      s.src.includes(`${s.binding} !== true`),
      `a discarded RPC error reads as null — compare ${s.binding} !== true so null denies, or destructure error and fail closed`
    ).toBe(true);
  });
});
