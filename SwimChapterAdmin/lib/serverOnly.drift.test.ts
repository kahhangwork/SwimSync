import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

const ROOT = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const files = ["app", "components", "lib"].flatMap((d) => sources(join(ROOT, d)));

const isClient = (src: string) => /^\s*["']use client["']/.test(src);

function resolveSpec(file: string, spec: string): string | null {
  const base = spec.startsWith("@/") ? join(ROOT, spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(file), spec) : null;
  if (!base) return null;
  for (const c of [base, `${base}.ts`, `${base}.tsx`, join(base, "index.ts"), join(base, "index.tsx")]) {
    try {
      if (statSync(c).isFile()) return c;
    } catch {
      continue;
    }
  }
  return null;
}

const ADMIN = join(ROOT, "lib", "supabase-admin.ts");

const importsOf = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s*["']([^"']+)["']/gm)]
    .map((m) => resolveSpec(file, m[1]))
    .filter((p): p is string => p !== null);

function reachesAdmin(file: string, seen: Set<string>): boolean {
  if (file === ADMIN) return true;
  if (seen.has(file)) return false;
  seen.add(file);
  return importsOf(file).some((dep) => reachesAdmin(dep, seen));
}

describe("the service-role client never reaches a 'use client' module", () => {
  const clientFiles = files.filter((f) => isClient(readFileSync(f, "utf8")));

  it("finds the client modules at all", () => {
    expect(clientFiles.length).toBeGreaterThanOrEqual(20);
  });

  it("no 'use client' module imports lib/supabase-admin, directly or through a server helper", () => {
    const hits = clientFiles.filter((f) => reachesAdmin(f, new Set())).map((f) => relative(ROOT, f));
    expect(hits).toEqual([]);
  });
});
