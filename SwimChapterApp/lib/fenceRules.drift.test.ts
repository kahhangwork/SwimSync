import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { dirname, join, resolve, sep } from "path";
import { ROW_LIMIT } from "../features/mark-attendance/constants";

const APP = join(__dirname, "..");
const SOURCE_ROOTS = ["app", "features", "components", "lib", "store"];

function stripComments(src: string): string {
  const out = src.split("");
  const blank = (from: number, to: number) => {
    for (let k = from; k < to; k++) if (out[k] !== "\n") out[k] = " ";
  };
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"' || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      i = j + 1;
    } else if (src.startsWith("//", i)) {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      blank(i, j);
      i = j;
    } else if (src.startsWith("/*", i)) {
      const end = src.indexOf("*/", i + 2);
      const stop = end === -1 ? src.length : end + 2;
      blank(i, stop);
      i = stop;
    } else i++;
  }
  return out.join("");
}

type Src = { file: string; code: string };

const rel = (full: string) => full.slice(APP.length + 1).split(sep).join("/");

function walk(dir: string, found: Src[] = []): Src[] {
  if (!existsSync(dir)) return found;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, found);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) {
      found.push({ file: rel(full), code: stripComments(readFileSync(full, "utf8")) });
    }
  }
  return found;
}

const ALL = SOURCE_ROOTS.flatMap((r) => walk(join(APP, r)));
const byFile = new Map(ALL.map((s) => [s.file, s]));
const lineOf = (code: string, index: number) => code.slice(0, index).split("\n").length;

function hits(srcs: Src[], re: RegExp): string[] {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  return srcs.flatMap((s) => [...s.code.matchAll(g)].map((m) => `${s.file}:${lineOf(s.code, m.index ?? 0)}  ${m[0]}`));
}

function assertNone(offenders: string[], guidance: string): void {
  if (offenders.length > 0) throw new Error(`${guidance}\n\n  ${offenders.join("\n  ")}\n`);
  expect(offenders).toEqual([]);
}

type Import = { file: string; spec: string; typeOnly: boolean; target: string };

function importsOf(s: Src): Import[] {
  const re = /^\s*import\s+(type\s+)?[^;]*?from\s+["']([^"']+)["']/gm;
  return [...s.code.matchAll(re)].map((m) => {
    const spec = m[2];
    const target = spec.startsWith("@/")
      ? spec.slice(2)
      : spec.startsWith(".")
        ? rel(resolve(join(APP, dirname(s.file)), spec))
        : spec;
    return { file: s.file, spec, typeOnly: Boolean(m[1]), target };
  });
}

const featureOf = (path: string) => /^features\/([^/]+)\//.exec(path)?.[1] ?? null;

function coachScope(): Src[] {
  const routes = ALL.filter((s) => s.file.startsWith("app/(coach)/"));
  const features = new Set(routes.flatMap((s) => importsOf(s).map((i) => featureOf(i.target + "/")).filter((f): f is string => f !== null)));
  return [...routes, ...ALL.filter((s) => features.has(featureOf(s.file) ?? ""))];
}

describe("fence rules — the purge's comment rules, as checks", () => {
  it("scans the app at all (not vacuously green)", () => {
    expect(ALL.length).toBeGreaterThan(200);
    expect(coachScope().filter((s) => s.file.startsWith("features/")).length).toBeGreaterThan(20);
  });

  it("the coach app never reads invoices or a class price, confirms a payment, or shows an Outstanding total (PRD: coaches see no money but their own pay)", () => {
    assertNone(
      hits(coachScope(), /["'`]invoices["'`]|confirm_invoice_paid|claim_invoice_paid|\bOutstanding\b|price_per_lesson/),
      "Money lives on the admin panel (PRD §7.21, 'Coaches no longer see any money'). A private coach holds the tenant-admin role and acts there."
    );
  });

  it("the coach app names the columns it reads: * or an empty select() would load the class price without naming it", () => {
    assertNone(hits(coachScope(), /["'`,(]\s*\*\s*[,"'`)]|\.select\(\s*\)/), "List the columns; price_per_lesson must stay out of the coach app.");
  });

  it("friends invited are read only by the invite sheet, never on every Payments visit", () => {
    const importers = ALL.flatMap(importsOf).filter((i) => i.target === "features/family/domain/useInvite").map((i) => i.file);
    expect(importers).toEqual(["features/family/ui/sheets/InviteSheet.tsx"]);
  });

  it("no feature imports another feature (shared code moves to lib/, it is not borrowed)", () => {
    const offenders = ALL.filter((s) => featureOf(s.file))
      .flatMap(importsOf)
      .filter((i) => {
        const to = featureOf(i.target + "/");
        return to !== null && to !== featureOf(i.file);
      })
      .map((i) => `${i.file}  ${i.spec}`);
    assertNone(offenders, "Each feature binds its own dao/; a second feature's binding is a second owner of the same call.");
  });

  it("React Native's own SafeAreaView stays inside <Screen>: it does nothing on Android, so headings sit under the clock", () => {
    const home = "components/ui/Screen.tsx";
    expect(byFile.has(home)).toBe(true);
    assertNone(hits(ALL.filter((s) => s.file !== home), /\bSafeAreaView\b/), `Use Screen from @/${home.replace(".tsx", "")}.`);
  });

  it("sharing uses the web APIs: no Share.share", () => {
    assertNone(hits(ALL, /\bShare\.share\(/), "Share.share is a no-op or an error on RN-web; referralShare uses navigator.share / navigator.clipboard.");
  });

  const PHONE_ONLY: Record<string, string> = {
    "expo-clipboard": "features/family/domain/copyText.ts",
    "expo-media-library": "features/family/domain/copyText.ts",
    "@react-native-community/datetimepicker": "components/ui/DateField.tsx",
  };

  it.each(Object.entries(PHONE_ONLY))("%s loads on a phone only: one file may name it, with require() behind a platform branch", (pkg, home) => {
    const name = pkg.replace(/[/.]/g, "\\$&");
    const inHome = ALL.filter((s) => s.file === home);
    expect(inHome).toHaveLength(1);
    assertNone(
      hits(ALL.filter((s) => s.file !== home), new RegExp(`["'\`]${name}(/[^"'\`]*)?["'\`]`)),
      `Only ${home} may use ${pkg}. A second user can load it on the live web app.`
    );
    const { code } = inHome[0];
    const uses = [...code.matchAll(new RegExp(`(\\brequire\\(|\\btypeof import\\()?["'\`]${name}(/[^"'\`]*)?["'\`]`, "g"))];
    const depthAt = (index: number) => code.slice(0, index).split("{").length - code.slice(0, index).split("}").length;
    const loose = uses.filter((m) => !m[1] || depthAt(m.index ?? 0) < 1).map((m) => `${home}:${lineOf(code, m.index ?? 0)}  ${m[0]}`);
    assertNone(loose, `Load ${pkg} with require() inside a function, in its phone branch. The top of the file runs on the web too.`);
    const all = uses.length;
    if (all > 0) expect(inHome[0].code).toMatch(/Platform\.OS\s*[!=]==\s*"web"/);
  });

  it("Alert.alert appears only inside lib/confirm.ts, behind a platform branch (it does nothing on web)", () => {
    const allowed = ["lib/confirm.ts"];
    const files = [...new Set(hits(ALL, /\bAlert\.alert\(/).map((h) => h.split(":")[0]))];
    assertNone(
      files.filter((f) => !allowed.includes(f)),
      "Use confirmAction or showNotice (lib/confirm.ts), the global Toast, or an inline error — they work on web AND native."
    );
    for (const f of allowed) expect(byFile.get(f)?.code).toMatch(/Platform\.OS\s*[!=]==\s*"web"/);
  });

  it("handleSave is a plain function: useSaveAttendance holds no useCallback or useMemo", () => {
    const code = byFile.get("features/mark-attendance/domain/useSaveAttendance.ts")?.code ?? "";
    expect(code.length).toBeGreaterThan(0);
    expect(code).not.toMatch(/\buse(Callback|Memo)\b/);
  });

  it("the save waits for the credit-note email before leaving the screen", () => {
    const code = byFile.get("features/mark-attendance/domain/useSaveAttendance.ts")?.code ?? "";
    const send = code.search(/\bawait\s+notifyCreditNotes\(/);
    const leave = code.search(/\bleaveScreen\(\)\s*;/);
    expect(send).toBeGreaterThan(-1);
    expect(leave).toBeGreaterThan(send);
  });

  it("test harnesses take dao/ and the client as TYPES only", () => {
    const harnesses = ALL.filter((s) => /^features\/[^/]+\/testing\//.test(s.file));
    expect(harnesses.length).toBeGreaterThan(0);
    const offenders = harnesses
      .flatMap(importsOf)
      .filter((i) => !i.typeOnly && (/\/dao\//.test(i.target) || i.target === "lib/supabase"))
      .map((i) => `${i.file}  ${i.spec}`);
    assertNone(offenders, "A value import reaches the real client; harnesses fake dao/ from its types.");
  });

  it("dao repo files return the query builder: no await, .then, try or ??", () => {
    const repos = ALL.filter((s) => /^features\/[^/]+\/dao\/[^/]+\.repo\.ts$/.test(s.file));
    expect(repos.length).toBeGreaterThan(5);
    assertNone(hits(repos, /\bawait\b|\.then\(|\btry\s*\{|\?\?/), "Unwrapping, defaults and error handling belong to domain/, where they are tested.");
  });

  it("an age is never defaulted to 0 when the date of birth is unknown", () => {
    assertNone(hits(ALL, /ageFromDob\([^)]*\)\s*(\?\?|\|\|)/), "An unknown age is null — a 0 reads as a newborn.");
  });

  it("the schedule's ROW_LIMIT stays below PostgREST's max_rows", () => {
    const toml = readFileSync(join(APP, "..", "supabase", "config.toml"), "utf8");
    const maxRows = Number(/^\s*max_rows\s*=\s*(\d+)/m.exec(toml)?.[1]);
    expect(maxRows).toBeGreaterThan(0);
    expect(ROW_LIMIT).toBeLessThan(maxRows);
  });
});
