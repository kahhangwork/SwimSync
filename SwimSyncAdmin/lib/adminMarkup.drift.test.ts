import ts from "typescript";
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..");

function code(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return code(p);
    return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
  });
}

function tsx(dir: string): string[] {
  return code(dir).filter((p) => p.endsWith(".tsx"));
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
});

describe("§7.249 — a table that keeps its own sort stays on the page while it reloads", () => {
  type Render = { where: string; tag: string; loading: string[] };
  type Unit = { name: string; hooks: string[]; renders: Render[] };

  function units(path: string, src: string): Unit[] {
    const file = ts.createSourceFile(path, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const waits = (node: ts.Node) => /loading/i.test(node.getText(file));
    const returns = (node: ts.Node): boolean =>
      ts.isReturnStatement(node) || (!ts.isFunctionLike(node) && !!ts.forEachChild(node, returns));
    const shortCircuits = [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken];

    function loadingAround(node: ts.Node, top: ts.Node) {
      const found: string[] = [];
      for (let at = node; at !== top; at = at.parent) {
        const up = at.parent;
        if (ts.isConditionalExpression(up) && up.condition !== at && waits(up.condition)) found.push(up.condition.getText(file));
        if (ts.isBinaryExpression(up) && shortCircuits.includes(up.operatorToken.kind) &&
          up.right === at && waits(up.left)) found.push(up.left.getText(file));
        if (ts.isIfStatement(up) && up.expression !== at && waits(up.expression)) found.push(up.expression.getText(file));
        if (ts.isBlock(up)) {
          for (const s of up.statements.filter(s => s.pos < at.pos)) {
            if (ts.isIfStatement(s) && waits(s.expression) && returns(s.thenStatement)) {
              found.push(s.expression.getText(file));
            }
          }
        }
      }
      return found;
    }

    return file.statements.flatMap((top) => {
      const name = ts.isFunctionDeclaration(top) ? top.name?.text
        : ts.isVariableStatement(top) ? top.declarationList.declarations[0].name.getText(file) : undefined;
      if (!name) return [];
      const unit: Unit = { name, hooks: [], renders: [] };
      (function visit(node: ts.Node) {
        if (ts.isCallExpression(node) && /^use[A-Z]/.test(node.expression.getText(file))) unit.hooks.push(node.expression.getText(file));
        if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && /^[A-Z]/.test(node.tagName.getText(file))) {
          unit.renders.push({ where: `${path} <${node.tagName.getText(file)}>`, tag: node.tagName.getText(file), loading: loadingAround(node, top) });
        }
        ts.forEachChild(node, visit);
      })(top);
      return [unit];
    });
  }

  function check(all: Unit[]) {
    const holds = new Set(["useLocalTable", "useTableSort"]);
    for (let size = 0; size !== holds.size;) {
      size = holds.size;
      for (const u of all) if (u.hooks.some(h => holds.has(h)) || u.renders.some(r => holds.has(r.tag))) holds.add(u.name);
    }
    return { holds, lost: all.flatMap(u => u.renders).filter(r => holds.has(r.tag) && r.loading.length) };
  }

  const STAYS_OR_NOTHING_TO_LOSE = [
    { where: "app/(admin)/assessment/[classId]/ui/ClassGridSection.tsx <AssessmentGrid>", when: ["!gridVisibleWhileLoading(p.s.loading, p.s.loadedFor, p.s.classId)"], why: "gridVisibleWhileLoading keeps it for the same class" },
    { where: "app/(admin)/students/ui/GradingModal.tsx <AssessmentGrid>", when: ["g.gradingFor && !gridVisibleWhileLoading(g.gradeLoading, g.gradeRoster[0]?.id ?? null, g.gradingFor.id)"], why: "gridVisibleWhileLoading keeps it for the same child" },
    { where: "app/(admin)/wages/page.tsx <PayrollCard>", when: ["w.loading"], why: "loads once, or again after a failure that showed no table" },
    { where: "app/(admin)/wages/ui/PayrollCard.tsx <PayoutBreakdown>", when: ["loadingPayouts", "loadError !== null && !loadingPayouts"], why: "a reload closes the open payout" },
  ];
  const real = check(["app", "components"].flatMap(d => code(join(ROOT, d)))
    .flatMap(f => units(relative(ROOT, f), readFileSync(f, "utf8"))));

  it("follows the sort from the hook to every page that shows it", () => {
    for (const name of ["ReferralsSection", "SubstitutesTable", "RoleGrid", "useRoles", "useUpcomingTable", "PlatformPage", "WagesPage"]) {
      expect(real.holds).toContain(name);
    }
    expect(real.holds.has("StudentTable")).toBe(false);
  });

  it("no page takes such a table away while loading — hide it, or keep the old rows until the new ones arrive", () => {
    const byPlace = (a: { where: string }, b: { where: string }) => a.where.localeCompare(b.where);
    expect(real.lost.map(r => ({ where: r.where, when: r.loading.map(c => c.replace(/\s+/g, " ")) })).sort(byPlace))
      .toEqual(STAYS_OR_NOTHING_TO_LOSE.map(({ where, when }) => ({ where, when })).sort(byPlace));
  });

  const table = "function Codes() { const t = useLocalTable(rows); return <table />; }";
  it.each([
    ["an early return", "if (r.loading) return <p>Loading…</p>; return <Codes />;"],
    ["a block that returns", "if (isLoading) { return null; } return <div><Codes /></div>;"],
    ["a choice", "return r.loading ? <p>Loading…</p> : <Codes />;"],
    ["&&", "return <div>{!r.loading && <Codes />}</div>;"],
    ["||", "return r.loading || <Codes />;"],
    ["an else", "if (r.loading) { note(); } else { return <Codes />; }"],
  ])("catches %s, on the page and one level down", (_, body) => {
    const direct = units("page.tsx", `${table} export default function Page() { ${body} }`);
    expect(check(direct).lost.map(r => r.where)).toEqual(["page.tsx <Codes>"]);
    const nested = units("page.tsx", `${table} function Section() { return <Codes />; } function Page() { ${body.replace("<Codes", "<Section")} }`);
    expect(check(nested).lost.map(r => r.where)).toEqual(["page.tsx <Section>"]);
  });

  it("allows a table that is hidden, told it is loading, or beside the loading line", () => {
    const page = "function Page() { if (r.loading) { log(\"return\"); } return <div>{r.loading && <p>Loading…</p>}<div hidden={r.loading}><Codes loading={r.loading} /></div></div>; }";
    expect(check(units("page.tsx", `${table} ${page}`)).lost).toEqual([]);
  });
});
