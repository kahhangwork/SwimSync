import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..", "..");
const BILLABLE = ["present", "trial_paid"];
const ALL_STATUSES = ["present", "absent", "cancelled_rain", "cancelled_coach", "trial_paid", "trial_free", "holiday"];
const DIRS = [
  "SwimChapterApp/app", "SwimChapterApp/components", "SwimChapterApp/constants", "SwimChapterApp/features", "SwimChapterApp/lib", "SwimChapterApp/store",
  "SwimChapterAdmin/app", "SwimChapterAdmin/components", "SwimChapterAdmin/lib", "supabase/functions",
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return ["node_modules", "bench"].includes(name) ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const sets = DIRS.flatMap((d) => sources(join(ROOT, d))).flatMap((file) => {
  const src = readFileSync(file, "utf8");
  return [...src.matchAll(/\[([^[\]]*)\]/g)].flatMap((m) => {
    const words = [...m[1].matchAll(/["']([a-z_]+)["']/g)].map((w) => w[1]);
    if (!words.includes("present") || !words.includes("trial_paid")) return [];
    if (ALL_STATUSES.every((st) => words.includes(st))) return [];
    return [{ where: `${relative(ROOT, file)}: [${words.join(", ")}]`, words }];
  });
});

describe("one billable set: every copy is exactly present + trial_paid (§7.5)", () => {
  it("finds the billable sets it guards", () => {
    expect(sets.length).toBeGreaterThanOrEqual(4);
  });

  it.each(sets.map((s) => [s.where, s] as const))("%s", (_where, s) => {
    expect(
      [...s.words].sort(),
      "a billable set that is not present + trial_paid — absent, trial_free and the cancellations are never billed; every copy must agree with generate-invoices/constants.ts BILLABLE"
    ).toEqual(BILLABLE);
  });
});
