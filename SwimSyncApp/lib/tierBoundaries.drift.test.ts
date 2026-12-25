
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, sep } from "node:path";

const APP = join(__dirname, "..");

type Page = { page: string; feature: string | null };

const PAGES: Page[] = [
  { page: "app/(coach)/classes/[id]/roster.tsx", feature: "roster" },
  { page: "app/(coach)/classes/[id]/attendance.tsx", feature: "mark-attendance" },
  { page: "app/(coach)/schedule/index.tsx", feature: "mark-attendance" },
  { page: "app/(coach)/week/index.tsx", feature: "mark-attendance" },
  { page: "app/(coach)/students/index.tsx", feature: "progress" },
  { page: "app/(coach)/students/[id].tsx", feature: "progress" },
  { page: "app/(parent)/home/index.tsx", feature: "family" },
  { page: "app/(parent)/home/add-child.tsx", feature: "add-child" },
  { page: "app/(parent)/home/child/[id].tsx", feature: "family" },
  { page: "app/(parent)/home/edit-child.tsx", feature: "edit-child" },
  { page: "app/(parent)/billing/index.tsx", feature: "family" },
  { page: "app/(parent)/billing/invoice/[id].tsx", feature: null },
  { page: "app/(parent)/billing/paynow.tsx", feature: null },
  { page: "app/invoice/[token].tsx", feature: "public-invoice" },
  { page: "app/package/[token].tsx", feature: "public-package" },
  { page: "app/(parent)/attendance/index.tsx", feature: "family" },
  { page: "app/(coach)/settings/index.tsx", feature: "coach-settings" },
  { page: "app/(coach)/classes/index.tsx", feature: "coach-classes" },
  { page: "app/(auth)/register.tsx", feature: "register" },
  { page: "app/(auth)/login.tsx", feature: "login" },
  { page: "app/(auth)/accept-invite.tsx", feature: "accept-invite" },
  { page: "app/(auth)/reset-password.tsx", feature: "reset-password" },
  { page: "app/(auth)/forgot-password.tsx", feature: "forgot-password" },
  { page: "app/(coach)/classes/[id]/grade.tsx", feature: "grade" },
  { page: "app/(coach)/pay/index.tsx", feature: "coach-settings" },
  { page: "app/(parent)/profile/index.tsx", feature: "family" },
  { page: "app/(parent)/profile/contact.tsx", feature: "contact" },
  { page: "app/(parent)/home/join-tenant.tsx", feature: "join-tenant" },
  { page: "app/(parent)/profile/change-password.tsx", feature: "change-password" },
  { page: "app/(coach)/settings/change-password.tsx", feature: "change-password" },
  { page: "app/welcome.tsx", feature: null },
  { page: "app/privacy.tsx", feature: "privacy" },
];

const FEATURES = [...new Set(PAGES.flatMap((p) => (p.feature === null ? [] : [p.feature])))];
const SCOPE_DIRS = FEATURES.map((f) => `features/${f}`);

type Allowed = { file: string; contains: string; why: string };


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

const rel = (full: string) => full.slice(APP.length + 1).split(sep).join("/");

function read(full: string): Src {
  const code = stripComments(readFileSync(full, "utf8"));
  return { file: rel(full), code, lines: code.split("\n") };
}

function sources(): Src[] {
  const found: Src[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) found.push(read(full));
    }
  };
  for (const dir of SCOPE_DIRS) walk(join(APP, dir));
  for (const { page } of PAGES) if (existsSync(join(APP, page))) found.push(read(join(APP, page)));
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

function clientHelpers(): string[] {
  const lib = join(APP, "lib");
  return readdirSync(lib)
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && f !== "supabase.ts")
    .filter((f) =>
      /from\s*["'](\.\/supabase|@\/lib\/supabase)["']/.test(
        stripComments(readFileSync(join(lib, f), "utf8"))
      )
    )
    .map((f) => f.replace(/\.tsx?$/, ""));
}

const HELPERS = clientHelpers();
const helperImport = new RegExp(
  `from\\s*["']@\\/lib\\/(${HELPERS.join("|") || "(?!)"})["']`
);

function dataAccess(s: Src): Site[] {
  const out: Site[] = [];
  s.lines.forEach((l, i) => {
    if (/\bsupabase\b/.test(l) || /\bfetch\s*\(/.test(l) || helperImport.test(l)) {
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

describe("app tier boundaries (route -> ui -> domain -> dao)", () => {
  const srcs = sources();

  it("scans every scoped route file at all (not vacuously green)", () => {
    for (const { page } of PAGES) expect(srcs.map((s) => s.file)).toContain(page);
    for (const dir of SCOPE_DIRS) expect(existsSync(join(APP, dir))).toBe(true);
    for (const { feature } of PAGES) expect(feature).not.toBe("null");
  });

  it("scans every features/ folder (none is orphaned from PAGES)", () => {
    const onDisk = readdirSync(join(APP, "features")).filter((d) =>
      statSync(join(APP, "features", d)).isDirectory()
    );
    expect(onDisk.filter((d) => !FEATURES.includes(d))).toEqual([]);
  });

  it("derives the client-holding lib/ helpers (check 3 is not blind to them)", () => {
    expect(HELPERS).toContain("markableFloor");
  });

  it("1. ui/ never imports dao/", () => {
    const offenders = srcs
      .filter((s) => inTier(s.file, "ui"))
      .flatMap(imports)
      .filter((i) => /(^|\/)dao(\/|$)/.test(i.text))
      .map(label);
    assertNone(offenders, "ui/ talks to domain/, never to dao/ directly.");
  });

  it("2. dao/ never imports React, react-native, expo-router, ui/, or @/components", () => {
    const offenders = srcs
      .filter((s) => inTier(s.file, "dao"))
      .flatMap(imports)
      .filter((i) =>
        /^react(-dom|-native)?(\/|$)|^expo-router(\/|$)|(^|\/)ui(\/|$)|^@\/components/.test(i.text)
      )
      .map(label);
    assertNone(offenders, "dao/ is transport only: no React, no presentation, no navigation.");
  });

  it("3. only dao/ reaches the network (client, fetch(, or a client-holding lib/ helper)", () => {
    const offenders = srcs
      .filter((s) => !inTier(s.file, "dao"))
      .flatMap(dataAccess)
      .filter((x) => !allowed(x, ALLOWED_DATA_ACCESS))
      .map(label);
    assertNone(
      offenders,
      "Data access belongs in features/<screen>/dao/. Do NOT add to " +
        "ALLOWED_DATA_ACCESS: it only shrinks."
    );
  });

  it("4. a route file imports its tiers, React, RN, expo-router, icons and @/components — never @/lib or @/store", () => {
    const offenders = PAGES.flatMap(({ page: p, feature }) => {
      const page = srcs.find((s) => s.file === p);
      if (!page) return [`${p}  (route file not found — see the scan test)`];
      const base = `^(react$|react-native$|expo-router$|@expo\\/vector-icons$|@\\/components\\/`;
      const ok = new RegExp(
        feature === null
          ? `${base})`
          : `${base}|@\\/features\\/${feature}\\/(ui|domain)\\/|@\\/features\\/${feature}\\/(constants|types)$)`
      );
      return imports(page)
        .filter((i) => !ok.test(i.text))
        .filter((i) => !allowed(i, ALLOWED_PAGE_IMPORTS))
        .map(label);
    });
    assertNone(
      offenders,
      "A route file is composition. Logic -> domain/, data -> dao/. Do NOT add to " +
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
