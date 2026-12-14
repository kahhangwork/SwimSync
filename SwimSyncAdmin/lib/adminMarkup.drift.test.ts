import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");

function tsx(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return tsx(p);
    return p.endsWith(".tsx") && !p.endsWith(".test.tsx") ? [p] : [];
  });
}

const FILES = ["app", "components"].flatMap((d) => tsx(join(ROOT, d))).map((f) => ({
  path: relative(ROOT, f),
  src: readFileSync(f, "utf8"),
}));

describe("§7.291 — a radio group built per item is named per grid instance", () => {
  const radios = FILES.flatMap(({ path, src }) =>
    [...src.matchAll(/<input\b(?:[^<>]|\{[^{}]*\})*?type="radio"(?:[^<>]|\{[^{}]*\})*?\/?>/g)].map((m) => ({ path, src, tag: m[0] })),
  );
  const templated = radios
    .map((r) => ({ ...r, name: /\bname=\{`([^`]*)`\}/.exec(r.tag)?.[1] }))
    .filter((r): r is typeof r & { name: string } => r.name !== undefined);

  it("finds the radios it guards, including at least one templated group", () => {
    expect(radios.length).toBeGreaterThanOrEqual(9);
    expect(templated.length).toBeGreaterThanOrEqual(1);
  });

  it("every templated radio name starts with a useId() prefix from the same component", () => {
    const offenders = templated
      .filter(({ src, name }) => {
        const prefix = /^\$\{(\w+)\}/.exec(name)?.[1];
        return !prefix || !new RegExp(`\\b${prefix}\\s*=\\s*useId\\(\\)`).test(src);
      })
      .map(({ path, name }) => `${path}: ${name}`);
    expect(offenders).toEqual([]);
  });
});

describe("§7.399 — no sr-only label inside a table header", () => {
  const headers = FILES.flatMap(({ path, src }) =>
    [...src.matchAll(/<(Th|th)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => ({ path, inner: m[2] })),
  );

  it("finds the table headers it guards", () => {
    expect(headers.length).toBeGreaterThanOrEqual(100);
  });

  it("no <Th>/<th> holds an sr-only element — it escapes the scroll box; use a visible header", () => {
    expect(headers.filter(({ inner }) => /\bsr-only\b/.test(inner)).map(({ path }) => path)).toEqual([]);
  });
});
