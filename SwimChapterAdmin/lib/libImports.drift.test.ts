import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = join(__dirname, "..");
const APP = join(ROOT, "app");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const files = [join(ROOT, "lib"), join(ROOT, "components")].flatMap(sources);

function intoRoute(file: string, spec: string): boolean {
  if (spec.startsWith("@/")) return spec.startsWith("@/app/");
  if (!spec.startsWith(".")) return false;
  const target = resolve(dirname(file), spec);
  return target === APP || target.startsWith(APP + "/");
}

describe("lib/ and components/ never import a route folder (§7.250)", () => {
  it("scans the shared folders at all", () => {
    expect(files.length).toBeGreaterThanOrEqual(50);
  });

  it("no shared module imports from app/", () => {
    const hits = files.flatMap((file) => {
      const src = readFileSync(file, "utf8");
      return [...src.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)]
        .filter((m) => intoRoute(file, m[1]))
        .map((m) => `${relative(ROOT, file)} → ${m[1]}`);
    });
    expect(
      hits,
      "a shared module importing a route — a lib/ pair with one importer moves into that route's dao/ or domain/ TOGETHER"
    ).toEqual([]);
  });
});
