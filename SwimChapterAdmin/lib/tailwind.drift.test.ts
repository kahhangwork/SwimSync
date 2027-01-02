import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const REPO = join(__dirname, "..", "..");
const APPS = [
  { root: "SwimChapterAdmin", config: "tailwind.config.ts" },
  { root: "SwimChapterApp", config: "tailwind.config.js" },
];
const SKIP = new Set(["node_modules", ".next", ".expo", "dist", "build", "coverage", "scripts", "supabase"]);
const TAILWIND = /className|"(bg|text|border|rounded|flex|gap|px|py|p|m|mx|my|w|h)-[a-z0-9]/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name) || name.startsWith(".")) return [];
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx?$/.test(name) && !/\.(test|d)\.tsx?$/.test(name) ? [p] : [];
  });
}

describe.each(APPS)("§7.191 — $root: every folder holding Tailwind classes is in tailwind content", ({ root, config }) => {
  const appDir = join(REPO, root);
  const scanned = [...readFileSync(join(appDir, config), "utf8").matchAll(/"\.\/([\w-]+)\/\*\*\/\*\.\{[^}]*\bts\b[^}]*\}"/g)].map(
    (m) => m[1],
  );
  const withClasses = sources(appDir)
    .filter((f) => TAILWIND.test(readFileSync(f, "utf8")))
    .map((f) => relative(appDir, f));

  it("reads the content globs and finds class-bearing files", () => {
    expect(scanned.length).toBeGreaterThanOrEqual(3);
    expect(withClasses.length).toBeGreaterThanOrEqual(100);
  });

  it("no file with Tailwind classes sits outside a content glob — add its folder to the config", () => {
    const outside = withClasses.filter((f) => !f.includes("/") || !scanned.includes(f.split("/")[0]));
    expect(outside).toEqual([]);
  });
});

describe.each([
  { css: "SwimChapterAdmin/app/globals.css" },
  { css: "SwimChapterApp/global.css" },
])("§7.181 — $css: no comment is closed early by a */ inside it", ({ css }) => {
  const src = readFileSync(join(REPO, css), "utf8");
  const outside = src.replace(/\/\*[\s\S]*?\*\//g, "");

  it("reads the stylesheet", () => {
    expect(src).toMatch(/@tailwind|@import/);
  });

  it("no */ is left once every comment is removed — write height/width, never h-*/w-*", () => {
    expect(outside.split("\n").filter((l) => l.includes("*/"))).toEqual([]);
  });
});
