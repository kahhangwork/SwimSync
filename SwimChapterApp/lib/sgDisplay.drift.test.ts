
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = join(__dirname, "..", "..");

const SCAN_DIRS = [
  "SwimChapterAdmin/app",
  "SwimChapterAdmin/components",
  "SwimChapterAdmin/lib",
  "SwimChapterApp/app",
  "SwimChapterApp/components",
  "SwimChapterApp/lib",
  "SwimChapterApp/features",
  "SwimChapterApp/store",
  "SwimChapterApp/constants",
];

const SCAN_FILES = ["SwimChapterAdmin/middleware.ts"];
const NOT_SCANNED = /^Swim(ChapterApp|ChapterAdmin)\/([^/]+\.config\.ts|[^/]+\.d\.ts)$/;

const ALLOWED: { file: string; contains: string; why: string }[] = [
  {
    file: "SwimChapterAdmin/app/(admin)/invoices/domain/invoiceRows.ts",
    contains: "parseInt(month) - 1",
    why: "billing month from parts, month+year only (moved from page.tsx at invoices Stage 4)",
  },
  {
    file: "SwimChapterApp/features/public-invoice/domain/monthLabel.ts",
    contains: "new Date(y, m - 1, 1)",
    why: "billing month from parts, month name only",
  },
  {
    file: "SwimChapterApp/lib/payoutBreakdown.ts",
    contains: "Number(month) - 1",
    why: "payout period from parts, month+year only",
  },

  {
    file: "SwimChapterAdmin/app/(admin)/accounting/domain/accounting.ts",
    contains: "Math.abs(v).toLocaleString",
    why: "formats a Number (currency); timeZone is meaningless here",
  },

  {
    file: "SwimChapterAdmin/app/(admin)/accounting/domain/accounting.ts",
    contains: "Date.UTC(y, mo - 1, 1)",
    why: "UTC-built Date formatted as UTC — the only correct pairing",
  },
];

const UTC_EXEMPT_FILES = [
  "SwimChapterAdmin/lib/lessonDates.ts",
  "SwimChapterApp/lib/lessonDates.ts",
];

const CALL = /\.toLocale(?:Date|Time)?String\s*\(/g;

function stripNoise(src: string): string {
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
      continue;
    }
    if (two === "/*") {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      blank(i, stop);
      i = stop;
      continue;
    }
    const c = src[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      blank(i + 1, j);
      i = j + 1;
      continue;
    }
    if (c === "`") {
      let j = i + 1;
      let seg = j;
      while (j < src.length && src[j] !== "`") {
        if (src[j] === "\\") {
          j += 2;
          continue;
        }
        if (src[j] === "$" && src[j + 1] === "{") {
          blank(seg, j);
          let depth = 1;
          j += 2;
          while (j < src.length && depth > 0) {
            if (src[j] === "{") depth++;
            else if (src[j] === "}") depth--;
            j++;
          }
          seg = j;
          continue;
        }
        j++;
      }
      blank(seg, j);
      i = j + 1;
      continue;
    }
    i++;
  }
  return out.join("");
}

function sourceFiles(): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      if (entry === "node_modules") continue;
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry))
        found.push(full);
    }
  };
  for (const dir of SCAN_DIRS) walk(join(ROOT, dir));
  return [...found, ...SCAN_FILES.map((file) => join(ROOT, file))];
}

function blockStart(raw: string, at: number): number {
  const floor = Math.max(0, at - 400);
  const gap = raw.lastIndexOf("\n\n", at);
  return gap === -1 ? floor : Math.max(floor, gap + 2);
}

type Site = { file: string; line: number; span: string; context: string };

function sitesIn(rel: string, raw: string): Site[] {
  const sites: Site[] = [];
  const src = stripNoise(raw);
  let m: RegExpExecArray | null;
  CALL.lastIndex = 0;
  while ((m = CALL.exec(src)) !== null) {
    let i = m.index + m[0].length;
    let depth = 1;
    while (i < src.length && depth > 0) {
      if (src[i] === "(") depth++;
      else if (src[i] === ")") depth--;
      i++;
    }
    sites.push({
      file: rel,
      line: src.slice(0, m.index).split("\n").length,
      span: raw.slice(m.index, i),
      context: raw.slice(blockStart(raw, m.index), i),
    });
  }
  return sites;
}

function callSites(): Site[] {
  return sourceFiles().flatMap((path) => sitesIn(path.slice(ROOT.length + 1), readFileSync(path, "utf8")));
}

function isAllowed(site: Site): boolean {
  return ALLOWED.some(
    (a) => a.file === site.file && site.context.includes(a.contains)
  );
}

function assertNone(offenders: string[], guidance: string): void {
  if (offenders.length > 0) {
    throw new Error(`${guidance}\n\n  ${offenders.join("\n  ")}\n`);
  }
  expect(offenders).toEqual([]);
}

const label = (s: Site) => `${s.file}:${s.line}`;

describe("dates are displayed in Singapore, not the viewer's timezone", () => {
  it("the scanner's own parser: offsets kept, ${} scanned, context bounded to its block (§7.230)", () => {
    const src = "const a = 1; // x.toLocaleString()\nconst t = `on ${d.toLocaleDateString()} at`;\nconst s = \"y.toLocaleString()\";";
    const stripped = stripNoise(src);
    expect(stripped.length).toBe(src.length);
    expect(stripped.split("\n").length).toBe(src.split("\n").length);
    expect(stripped.match(new RegExp(CALL.source, "g"))?.length).toBe(1);
    expect(stripped.indexOf(".toLocaleDateString(")).toBe(src.indexOf(".toLocaleDateString("));
    const two = "function a() {\n  const sg = 1;\n}\n\nfunction b() {\n  return d.toLocaleString();\n}";
    const at = two.indexOf(".toLocaleString(");
    expect(two.slice(blockStart(two, at), at)).not.toContain("const sg");
    expect(blockStart("x".repeat(1000), 900)).toBe(500);
  });

  it("the scanner's own parser: a site's span is its ARGUMENTS only, so a timeZone elsewhere in the function cannot satisfy the guard", () => {
    const src = 'function f() {\n  const o = { timeZone: "Asia/Singapore" };\n  return d.toLocaleString();\n}';
    const [site] = sitesIn("x.ts", src);
    expect(site.span).toBe(".toLocaleString()");
    expect(site.context).toContain("timeZone");
    expect(/timeZone/.test(site.span)).toBe(false);
  });

  it("ALLOWED is snippet-scoped: every entry names a real snippet, and its file alone allows nothing", () => {
    const sites = callSites();
    for (const a of ALLOWED) {
      expect([a.file, a.contains.length >= 8]).toEqual([a.file, true]);
      expect([a.file, a.contains, sites.some((s) => s.file === a.file && s.context.includes(a.contains))]).toEqual([
        a.file,
        a.contains,
        true,
      ]);
      expect(isAllowed({ file: a.file, line: 1, span: ".toLocaleString()", context: "d.toLocaleString()" })).toBe(false);
    }
  });

  it("no Number formatter carries a timeZone to silence the scanner", () => {
    const NUMBER_OPTION = /\bstyle\s*:|minimumFractionDigits|maximumFractionDigits|\bcurrency\s*:/;
    const offenders = callSites()
      .filter((s) => /timeZone/.test(s.span) && NUMBER_OPTION.test(s.span))
      .map(label);
    assertNone(offenders, "A timeZone on a Number formatter does nothing: list the site in ALLOWED instead.");
  });

  it("finds call sites at all (the scanner is not vacuously green)", () => {
    expect(callSites().length).toBeGreaterThan(5);
  });

  it("scans every .ts/.tsx either app ships, wherever it moves (§7.233)", () => {
    const tracked = execFileSync("git", ["-C", ROOT, "ls-files", "SwimChapterApp", "SwimChapterAdmin"], { encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f));
    expect(tracked.length).toBeGreaterThan(500);
    const outside = tracked.filter((f) => !NOT_SCANNED.test(f) && !SCAN_FILES.includes(f) && !SCAN_DIRS.some((d) => f.startsWith(d + "/")));
    expect(outside).toEqual([]);
  });

  it("has no date rendered without a timeZone", () => {
    const offenders = callSites()
      .filter((s) => !/timeZone/.test(s.span))
      .filter((s) => !isAllowed(s))
      .map(label);

    assertNone(
      offenders,
      "Use formatSgStamp() from lib/lessonDates.ts — it pins Asia/Singapore and " +
        "accepts a timestamptz or a YYYY-MM-DD. If this site formats a Number, or " +
        "a Date built from its own parts, add it to ALLOWED with a snippet and a reason."
    );
  });

  it("never asks the date-only helper for a time of day, which would always read 12:00 am", () => {
    const tracked = execFileSync("git", ["-C", ROOT, "ls-files", "-co", "--exclude-standard", "SwimChapterApp", "SwimChapterAdmin"], { encoding: "utf8" })
      .split("\n")
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f) && !UTC_EXEMPT_FILES.includes(f) && existsSync(join(ROOT, f)));
    const offenders = tracked.flatMap((f) => {
      const src = readFileSync(join(ROOT, f), "utf8");
      if (!/\bformatSg(Stamp|Date)\(/.test(src)) return [];
      return [...src.matchAll(/\{[^{}]*\b(?:hour|minute|timeStyle):[^{}]*\}/g)].filter((m) => !/timeZone:/.test(m[0])).map(() => f);
    });
    assertNone(offenders, "formatSgStamp() keeps the date and drops the time. Use formatSgMoment() in the admin, momentText() in the app.");
  });

  it("has no date pinned to UTC outside the helper that must", () => {
    const offenders = callSites()
      .filter((s) => /timeZone:\s*["']UTC["']/.test(s.span))
      .filter((s) => !UTC_EXEMPT_FILES.includes(s.file))
      .filter((s) => !isAllowed(s))
      .map(label);

    assertNone(
      offenders,
      'timeZone: "UTC" on a timestamptz renders the wrong date eight hours a day ' +
        "while satisfying a naive guard. UTC is correct only for a Date built as " +
        "UTC (Date.UTC(...) or a parsed YYYY-MM-DD)."
    );
  });

  it("keeps the two lessonDates.ts copies byte-identical", () => {
    const drop3 = (p: string) =>
      readFileSync(join(ROOT, p), "utf8")
        .split("\n")
        .filter((_, i) => i !== 2)
        .join("\n");

    expect(drop3("SwimChapterApp/lib/lessonDates.ts")).toBe(
      drop3("SwimChapterAdmin/lib/lessonDates.ts")
    );
  });
});
