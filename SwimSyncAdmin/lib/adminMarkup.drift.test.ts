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

describe("§7.249 — sort state is never held below a page's loading switch", () => {
  const holders = FILES.filter(({ path, src }) => /\/ui\/[^/]+\.tsx$/.test(path) && /\buseTableSort<[^>]+>\(/.test(src)).map(({ path }) => {
    const pageDir = path.slice(0, path.indexOf("/ui/"));
    const page = FILES.find((f) => f.path === `${pageDir}/page.tsx`);
    const name = path.slice(path.lastIndexOf("/") + 1, -4);
    return { path, page, name };
  });

  it("finds the ui tables that keep their own sort, each with its page", () => {
    expect(holders.length).toBeGreaterThanOrEqual(8);
    expect(holders.filter((h) => !h.page).map((h) => h.path)).toEqual([]);
  });

  it("no such page returns early or branches on loading around the table — keep the sort in the domain hook instead", () => {
    const offenders = holders.filter(({ page, name }) => {
      const src = page!.src;
      const at = src.search(new RegExp(`<${name}\\b`));
      const before = src.slice(0, at);
      return (
        at < 0 ||
        /\bif\s*\(\s*!?(?:\w+\.)?loading\b[^)]*\)\s*(?:\{\s*)?return\b/.test(before) ||
        /(?:\w+\.)?loading\s*(?:\?|&&)[^;]*$/.test(before.slice(-300))
      );
    });
    expect(offenders.map(({ path }) => path)).toEqual([]);
  });
});
