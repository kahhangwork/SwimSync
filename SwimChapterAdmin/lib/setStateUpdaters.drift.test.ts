import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const REPO = join(__dirname, "..", "..");
const DIRS = [
  "SwimChapterApp/app", "SwimChapterApp/components", "SwimChapterApp/features", "SwimChapterApp/lib", "SwimChapterApp/store",
  "SwimChapterAdmin/app", "SwimChapterAdmin/components", "SwimChapterAdmin/lib",
];

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name) ? [p] : [];
  });
}

function closeOf(src: string, open: number): number {
  const pair: Record<string, string> = { "(": ")", "{": "}", "[": "]" };
  const stack: string[] = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c in pair) stack.push(pair[c]);
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

const updaters = DIRS.flatMap((d) => sources(join(REPO, d))).flatMap((f) => {
  const src = readFileSync(f, "utf8");
  return [...src.matchAll(/\bset[A-Z]\w*\(\s*(?:\(\s*(\w*)[^)]*\)|(\w+))\s*=>\s*\{/g)].map((m) => {
    const open = m.index! + m[0].length - 1;
    return { path: relative(REPO, f), param: m[1] || m[2], body: src.slice(open, closeOf(src, open) + 1) };
  });
});

describe("§7.331 — a setState updater assigns nothing outside itself", () => {
  it("finds the block-bodied updaters it guards", () => {
    expect(updaters.length).toBeGreaterThanOrEqual(10);
  });

  it("no updater writes an outer variable — React may run it after the next line; read a ref instead", () => {
    const offenders = updaters.flatMap(({ path, param, body }) => {
      const local = new Set([...body.matchAll(/\b(?:const|let|var)\s+(\w+)/g)].map((x) => x[1]));
      return [...body.matchAll(/(?<![.\w])(\w+)\s*(?:=(?!=|>)|\+=|-=|\+\+|--)/g)]
        .map((a) => a[1])
        .filter((v) => !local.has(v) && v !== param)
        .map((v) => `${path}: ${v}`);
    });
    expect(offenders).toEqual([]);
  });
});
