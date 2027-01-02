
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const ADMIN = join(__dirname, "..");

const SCOPE_DIRS = [
  "app/(admin)/students",
  "app/(admin)/coaches",
  "app/(admin)/admins",
  "app/(admin)/parents",
  "app/(admin)/unassigned",
  "app/(admin)/claims",
  "app/(admin)/progress",
  "app/(admin)/packages",
  "app/(admin)/attendance",
  "app/(admin)/substitutes",
  "app/(admin)/holidays",
  "app/(admin)/calendar",
  "app/(admin)/lessons",
  "app/(admin)/invoices",
  "app/(admin)/classes",
  "app/(admin)/wages",
  "app/(admin)/credit-notes",
  "app/(admin)/referrals",
  "app/(admin)/accounting",
  "app/(admin)/platform",
  "app/(admin)/levels",
  "app/(admin)/trials",
  "app/(admin)/makeups",
  "app/(admin)/assessment",
  "app/(admin)/assessment/[classId]",
  "app/(admin)/lessons/[classId]/[date]",
  "app/(admin)/dashboard",
  "app/(admin)/business",
  "app/(admin)/locations",
  "app/(admin)/history",
  "app/(admin)/overview",
  "app/(admin)/settings/setup",
  "app/(admin)/settings/class-types",
  "app/(admin)/settings/progress",
  "app/(admin)/settings/packages",
  "app/(admin)/settings/invoices",
  "app/(admin)/settings/missed-lessons",
  "app/(admin)/settings/coach-pay",
  "app/(admin)/settings/referrals",
  "app/login",
  "app/accept-invite",
  "app/reset-password",
  "app/two-step",
  "app/two-step/manage",
  "app/forgot-password",
  "app/(admin)/roles",
];

const UNSCOPED_PAGES = ["app/page.tsx"];

const SCOPE_FILES = ["components/AssessmentGrid.tsx"];

const PAGES = SCOPE_DIRS.map((d) => `${d}/page.tsx`);

type Allowed = { file: string; contains: string; why: string };

const F_PLATFORM = "app/(admin)/platform/page.tsx";


const ALLOWED_DATA_ACCESS: Allowed[] = [
];

const ALLOWED_PAGE_IMPORTS: Allowed[] = [
];


function stripComments(src: string): string {
  const out = src.split("");
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  while (i < src.length) {
    const two = src.slice(i, i + 2);
    if (two === "//") {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      blank(i, j);
      i = j;
    } else if (two === "/*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      blank(i, stop);
      i = stop;
    } else i++;
  }
  return out.join("");
}

type Src = { file: string; code: string; lines: string[] };

function sources(): Src[] {
  const found: Src[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        if (existsSync(join(full, "page.tsx"))) continue;
        walk(full);
      } else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
        const code = stripComments(readFileSync(full, "utf8"));
        found.push({
          file: full.slice(ADMIN.length + 1).split(sep).join("/"),
          code,
          lines: code.split("\n"),
        });
      }
    }
  };
  for (const dir of SCOPE_DIRS) walk(join(ADMIN, dir));
  for (const file of SCOPE_FILES) {
    const code = stripComments(readFileSync(join(ADMIN, file), "utf8"));
    found.push({ file, code, lines: code.split("\n") });
  }
  return found;
}

const inTier = (file: string, tier: "ui" | "domain" | "dao") =>
  file.includes(`/${tier}/`);

type Site = { file: string; line: number; text: string };

function imports(s: Src): Site[] {
  const out: Site[] = [];
  const re = /(?:\bfrom\s*|^\s*import\s*)["']([^"'\n<>]+)["']/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s.code)) !== null) {
    out.push({
      file: s.file,
      line: s.code.slice(0, m.index).split("\n").length,
      text: m[1],
    });
  }
  return out;
}

function dataAccess(s: Src): Site[] {
  const out: Site[] = [];
  s.lines.forEach((l, i) => {
    if (/\bsupabase\b/.test(l) || /\bfetch\s*\(/.test(l)) {
      const joined = /\bsupabase\s*$/.test(l) ? `${l} ${s.lines[i + 1] ?? ""}` : l;
      out.push({ file: s.file, line: i + 1, text: joined.replace(/\s+/g, " ") });
    }
  });
  return out;
}

const allowed = (site: Site, list: Allowed[]) =>
  list.some((a) => a.file === site.file && site.text.includes(a.contains));

function assertNone(offenders: string[], guidance: string): void {
  if (offenders.length > 0) {
    throw new Error(`${guidance}\n\n  ${offenders.join("\n  ")}\n`);
  }
  expect(offenders).toEqual([]);
}

const label = (s: Site) => `${s.file}:${s.line}  ${s.text.trim()}`;

describe("admin tier boundaries (page -> ui -> domain -> dao)", () => {
  const srcs = sources();

  it("every page.tsx under app/ is its own SCOPE_DIRS entry or named in UNSCOPED_PAGES (§7.233, §7.247)", () => {
    const pages: string[] = [];
    const walkPages = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) walkPages(full);
        else if (name === "page.tsx") pages.push(full.slice(ADMIN.length + 1).split(sep).join("/"));
      }
    };
    walkPages(join(ADMIN, "app"));
    expect(pages.length).toBeGreaterThan(30);
    const fenced = new Set([...PAGES, ...UNSCOPED_PAGES]);
    expect(pages.filter((p) => !fenced.has(p))).toEqual([]);
    expect(UNSCOPED_PAGES.filter((p) => !pages.includes(p))).toEqual([]);
  });

  it("scans every scoped page at all (not vacuously green)", () => {
    for (const page of PAGES) expect(srcs.map((s) => s.file)).toContain(page);
    for (const file of SCOPE_FILES) expect(srcs.map((s) => s.file)).toContain(file);
  });

  it("1. ui/ never imports dao/", () => {
    const offenders = srcs
      .filter((s) => inTier(s.file, "ui"))
      .flatMap(imports)
      .filter((i) => /(^|\/)dao(\/|$)/.test(i.text))
      .map(label);
    assertNone(offenders, "ui/ talks to domain/, never to dao/ directly.");
  });

  it("2. dao/ never imports React, ui/, or @/components", () => {
    const offenders = srcs
      .filter((s) => inTier(s.file, "dao"))
      .flatMap(imports)
      .filter((i) =>
        /^react(-dom)?(\/|$)|(^|\/)ui(\/|$)|^@\/components/.test(i.text)
      )
      .map(label);
    assertNone(offenders, "dao/ is transport only: no React, no presentation.");
  });

  it("3. only dao/ uses the supabase client or calls fetch(", () => {
    const offenders = srcs
      .filter((s) => !inTier(s.file, "dao"))
      .flatMap(dataAccess)
      .filter((x) => !allowed(x, ALLOWED_DATA_ACCESS))
      .map(label);
    assertNone(
      offenders,
      "Data access belongs in dao/students.{repo,rpc,api}.ts. Do NOT add to " +
        "ALLOWED_DATA_ACCESS: it only shrinks."
    );
  });

  it("4. page.tsx imports its tiers, React, Next and @/components, never @/lib", () => {
    const ok = /^(react$|next\/|@\/components\/|\.\/(ui|domain)\/|\.\/(constants|types)$)/;
    const offenders = PAGES.flatMap((p) => {
      const page = srcs.find((s) => s.file === p)!;
      return imports(page)
        .filter((i) => !ok.test(i.text))
        .filter((i) => !allowed(i, ALLOWED_PAGE_IMPORTS))
        .map(label);
    });
    assertNone(
      offenders,
      "page.tsx is composition. Logic -> domain/, data -> dao/. Do NOT add to " +
        "ALLOWED_PAGE_IMPORTS: it only shrinks."
    );
  });

  it("has no unused allowlist entries (the ledger only shrinks)", () => {
    const stale: string[] = [];
    const ledgers: [string, Allowed[], (s: Src) => Site[]][] = [
      ["ALLOWED_DATA_ACCESS", ALLOWED_DATA_ACCESS, dataAccess],
      ["ALLOWED_PAGE_IMPORTS", ALLOWED_PAGE_IMPORTS, imports],
    ];
    for (const [name, list, pick] of ledgers) {
      for (const a of list) {
        const s = srcs.find((x) => x.file === a.file);
        const hit = s !== undefined && pick(s).some((site) => allowed(site, [a]));
        if (!hit) stale.push(`${name}: ${a.file} lacks ${JSON.stringify(a.contains)}`);
      }
    }
    assertNone(stale, "The code moved. Delete the entry; that is the point.");
  });
});
