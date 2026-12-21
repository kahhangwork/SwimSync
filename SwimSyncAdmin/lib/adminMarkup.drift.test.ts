import ts from "typescript";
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
  function sortControls(src: string) {
    const file = ts.createSourceFile("table.tsx", src, ts.ScriptTarget.Latest);
    let local = false;
    let pager = false;
    let sortable = false;
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && node.expression.getText(file) === "useTableSort") local = true;
      if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
        const tag = node.tagName.getText(file);
        if (tag === "TablePager") pager = true;
        if (tag === "Th") {
          const props = node.attributes.properties.filter(ts.isJsxAttribute).map(prop => prop.name.getText(file));
          if (props.includes("sort") && props.includes("sortKey")) sortable = true;
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(file);
    return { local, paginatedSort: pager && sortable };
  }

  const tables = FILES.filter(({ path }) => /\/ui\/[^/]+\.tsx$/.test(path)).map(({ path, src }) => {
    const pageDir = path.slice(0, path.indexOf("/ui/"));
    const page = FILES.find((f) => f.path === `${pageDir}/page.tsx`);
    const name = path.slice(path.lastIndexOf("/") + 1, -4);
    return { path, page, name, ...sortControls(src) };
  }).filter(table => table.local || table.paginatedSort);
  const holders = tables.filter(table => table.local);

  it("detects typed and inferred local sort calls but ignores imports and text", () => {
    expect(sortControls("useTableSort<Row>({})").local).toBe(true);
    expect(sortControls("useTableSort({})").local).toBe(true);
    expect(sortControls('import { useTableSort } from "@/components/Table"; "useTableSort<Row>({})"').local).toBe(false);
  });

  it("finds local and paginated sortable tables, each with its page", () => {
    expect(tables.length).toBeGreaterThanOrEqual(8);
    expect(tables.filter(t => !t.page).map(t => t.path)).toEqual([]);
  });

  it("keeps Coaches sorted by the server across pages", () => {
    expect(tables.find(t => t.path === "app/(admin)/coaches/ui/CoachesTable.tsx"))
      .toMatchObject({ local: false, paginatedSort: true });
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
