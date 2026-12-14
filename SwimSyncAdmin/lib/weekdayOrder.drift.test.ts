import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const GETDAY_MAP = { file: "lib/lessonDates.ts", order: ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] };

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const lists = [join(ROOT, "app"), join(ROOT, "lib"), join(ROOT, "components")].flatMap(sources).flatMap((file) => {
  const src = readFileSync(file, "utf8");
  return [...src.matchAll(/\[([^[\]]*)\]/g)].flatMap((m) => {
    const words = [...m[1].matchAll(/["'`]([A-Za-z]+)["'`]/g)].map((w) => w[1].toLowerCase());
    const days = words.map((w) => DAYS.find((d) => w === d || w.startsWith(d) && /day$/.test(w)));
    if (words.length !== 7 || days.some((d) => !d) || new Set(days).size !== 7) return [];
    return [{ file: relative(ROOT, file), order: days as string[] }];
  });
});

describe("one weekday order: every weekday list in admin is Monday-first (§7.380)", () => {
  it("finds the weekday lists it guards", () => {
    expect(lists.length).toBeGreaterThanOrEqual(5);
  });

  it.each(lists.map((l) => [`${l.file}: ${l.order.join(",")}`, l] as const))("%s", (_where, l) => {
    const isGetDayMap = l.file === GETDAY_MAP.file && l.order.join() === GETDAY_MAP.order.join();
    expect(
      isGetDayMap ? DAYS : l.order,
      `a second weekday order — sort by dayOfWeekOrder() from @/lib/tableSort, or list the days Monday-first`
    ).toEqual(DAYS);
  });
});
