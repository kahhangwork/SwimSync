import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return name === "node_modules" ? [] : sources(p);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) && !name.endsWith(".d.ts") ? [p] : [];
  });
}

const files = [join(ROOT, "app"), join(ROOT, "components")]
  .flatMap(sources)
  .filter((f) => relative(ROOT, f) !== join("components", "ContactHint.tsx"));

const CHECK = /\b(checkSgPhone|checkEmail)\s*\(/;

function braceExpressions(src: string, opener: RegExp): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(opener)) {
    let depth = 0;
    let i = m.index! + m[0].length - 1;
    const start = i;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) break;
    }
    out.push(src.slice(start, i + 1));
  }
  return out;
}

function parenConditions(src: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(/\bif\s*\(/g)) {
    let depth = 0;
    let i = m.index! + m[0].length - 1;
    const start = i;
    for (; i < src.length; i++) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")" && --depth === 0) break;
    }
    out.push(src.slice(start, i + 1));
  }
  return out;
}

const callers = files.filter((f) => CHECK.test(readFileSync(f, "utf8")));

describe("contact checks are advisory — no save is ever refused on a phone or email's shape", () => {
  it("finds the screens that render the checks", () => {
    expect(callers.length).toBeGreaterThanOrEqual(4);
  });

  it("no disabled={…} expression consults checkSgPhone or checkEmail", () => {
    const hits = files.flatMap((f) =>
      braceExpressions(readFileSync(f, "utf8"), /\bdisabled=\{/g)
        .filter((e) => CHECK.test(e))
        .map((e) => `${relative(ROOT, f)}: disabled=${e}`)
    );
    expect(hits).toEqual([]);
  });

  it("no if (…) guard branches on checkSgPhone or checkEmail", () => {
    const hits = files.flatMap((f) =>
      parenConditions(readFileSync(f, "utf8"))
        .filter((c) => CHECK.test(c))
        .map((c) => `${relative(ROOT, f)}: if ${c}`)
    );
    expect(hits).toEqual([]);
  });

  it("the save logic in domain/ and dao/ never calls a contact check", () => {
    const hits = callers
      .map((f) => relative(ROOT, f))
      .filter((r) => /(^|\/)(domain|dao)\//.test(r));
    expect(hits).toEqual([]);
  });
});
