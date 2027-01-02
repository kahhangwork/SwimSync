import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, langOf } from "./comments.mjs";
import { APPS, PROJECTS } from "../../tools/eslint/lint.config.mjs";

const BASELINE = "scripts/lint-baseline.tsv";
const FLOOR = 1000;
const HOOKS = "react-hooks/rules-of-hooks";
const UNUSED = "@typescript-eslint/no-unused-vars";
const FLOATING = "@typescript-eslint/no-floating-promises";
const VOID_SAVE = "swimsync/no-void-save";
const SWALLOWED = "swimsync/no-swallowed-save";
const LATE = "swimsync/no-late-answer";
const BARE_FETCH = "swimsync/no-bare-fetch";
const GUARD = "swimsync/one-load-guard";
const SUBTITLE = "swimsync/no-subtitle-literal";
const UNTYPED = "swimsync/await-untyped-step";
const FIXTURE = "swimsync-tests/fixture-write-error";
const ABSENCE = "swimsync-tests/no-absence-wait";
const ON_TOP = "swimsync-tests/count-on-top";
const PLACEHOLDER = "swimsync-tests/placeholder-in-app";
const RACE = "swimsync-tests/wait-after-save";
const SLEEP = "swimsync-tests/no-sleep-after-load";
const ADVICE = {
  [HOOKS]: "call every hook at the top level of a component or hook, before any early return",
  [UNUSED]: "delete it, or start the name with _ if a signature needs it",
  [FLOATING]: "await it and read its error; a Supabase query that nobody awaits is never sent. In an app, `void load()` is fine for a read that shows its own failure",
  [VOID_SAVE]: "await the save and read its error; a press can take it directly, onClick={save}",
  [SWALLOWED]: "show the error, or return it to the caller",
  [LATE]: "give the effect a cleanup that sets stale = true and check it after every wait, or in the admin use useGuardedLoad() and check isStale()",
  [BARE_FETCH]: "call apiFetch() from lib/apiFetch.ts, which answers { ok: false } instead of throwing",
  [GUARD]: "use useGuardedLoad() from components/useGuardedLoad.ts: it counts the loads and always runs the newest one",
  [SUBTITLE]: "show a live fact (a count, an amount, a date, a name) or leave the subtitle out",
  "swimsync/no-inline-explanation": "use InfoTip for optional help or remove repeated copy",
  "swimsync/no-nested-info-tip": "render the help button beside the action",
  [UNTYPED]: "put await in front of it",
  [FIXTURE]: "destructure { error } and throw or assert on it, or end the write with .throwOnError()",
  [ABSENCE]: "name what must be on the page as well as what must be gone, or use waitForNone(locator, { scope })",
  [ON_TOP]: "wrap the locator in onTop(...), or find it with getByRole",
  [PLACEHOLDER]: "copy the placeholder from the app, or use getByPlaceholder()",
  [RACE]: "wait for the app's own redirect or message before loading a page: settles, waitForURL, untilText",
  [SLEEP]: "wait for what the page shows: untilText, settles, waitForAny, pollUntil. A sleep with nothing to see is marked // sleep-ok: <why>",
};
const RULES = Object.keys(ADVICE);

const args = process.argv.slice(2);
const staged = args.includes("--staged");
const write = args.includes("--write");
if (args.length > 1 || args.some((a) => a !== "--staged" && a !== "--write")) {
  console.error("usage: check-lint.sh [--staged | --write]");
  process.exit(2);
}

const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 256 << 20, stdio: ["ignore", "pipe", "pipe"] });
const broken = (why) => {
  console.error(`✗ check-lint is broken: ${why}`);
  process.exit(2);
};
const paths = (out) => out.split("\0").filter(Boolean);

const req = createRequire(join(ROOT, "tools/eslint/package.json"));
const { ESLint } = req("eslint");
const { clearCaches } = req("@typescript-eslint/parser");
const newLinter = () =>
  new ESLint({
    cwd: ROOT,
    overrideConfigFile: join(ROOT, "tools/eslint/lint.config.mjs"),
    allowInlineConfig: false,
  });
let eslint = newLinter();

async function lint(src, path) {
  const [result] = await eslint.lintText(src, { filePath: join(ROOT, path), warnIgnored: true });
  const other = result?.messages.find((m) => !RULES.includes(m.ruleId));
  if (!result || other) broken(`ESLint cannot lint ${path}: ${other?.message ?? "no result"}`);
  return result.messages;
}

const QUERY = `import { supabase } from "@/lib/supabase";\nexport async function save() {\n  /* eslint-disable */\n  supabase.from("students").update({ full_name: "x" }).eq("id", "1");\n}\n`;
const SAVE = QUERY.replace("  supabase", "  await supabase");
const HOOK = `import { useState } from "react";\nexport function useX(on: boolean) {\n  if (on) return 1;\n  return useState(0)[0];\n}\n`;
const DEAD = `import { readFileSync } from "node:fs";\nexport const a = (_b) => 1;\n`;
const STEP = `import { launch, tap } from "./lib.mjs";\nconst { page } = await launch();\n`;
const ENGINE = `import { createClient } from "npm:@supabase/supabase-js@2";\nimport { assertRejects } from "jsr:@std/assert@1";\nconst db = createClient("", "");\n`;
const effect = (body, deps = "[id]", before = "") =>
  `import { useCallback, useEffect, useRef, useState } from "react";\nexport { useCallback };\nexport function useX(id: string, get: (x: string) => Promise<string>) {\n  const [value, setValue] = useState("");\n  const turn = useRef(0);\n${before}  useEffect(() => {\n${body}\n  }, ${deps});\n  return { value, turn, get };\n}\n`;
const LATE_HITS = [
  effect("    void get(id).then(setValue);"),
  effect("    void get(id).then((v) => setValue(v));"),
  effect("    void (async () => {\n      setValue(await get(id));\n    })();"),
  effect("    void load();", "[load]", "  const load = useCallback(async () => {\n    const v = await get(id);\n    setValue(v);\n  }, [id, get]);\n"),
  effect("    let stale = false;\n    void (async () => {\n      const a = await get(id);\n      if (stale) return;\n      const b = await get(a);\n      setValue(b);\n    })();\n    return () => {\n      stale = true;\n    };"),
  `import { useCallback, useState } from "react";\nexport function useX(id: string, get: (x: string) => Promise<string>) {\n  const [value, setValue] = useState("");\n  const loadData = useCallback(async () => {\n    setValue(await get(id));\n  }, [id, get]);\n  return { value, loadData };\n}\n`,
];
const LATE_OK = [
  effect("    void get(id).then(setValue);", "[]"),
  effect("    setValue(id);"),
  effect("    let stale = false;\n    void get(id).then((v) => {\n      if (!stale) setValue(v);\n    });\n    return () => {\n      stale = true;\n    };"),
  effect("    const mine = ++turn.current;\n    void get(id).then((v) => {\n      if (mine !== turn.current) return;\n      setValue(v);\n    });"),
  effect("    const mine = ++turn.current;\n    void load(id, () => mine !== turn.current);", "[id]", "  async function load(x: string, isStale: () => boolean = () => false) {\n    if (!x) setValue(\"\");\n    const v = await get(x);\n    if (isStale()) return;\n    setValue(v);\n  }\n"),
  effect("    void load();", "[load]", "  const load = useCallback(async () => {\n    const mine = ++turn.current;\n    const fresh = () => mine === turn.current;\n    const v = await get(id);\n    if (!fresh()) return;\n    setValue(v);\n  }, [id, get]);\n"),
];
const PULL = "SwimChapterAdmin/lib/lateAnswer.fixture.ts";
const pulls = (name, deps = `[${name}]`, hook = ["useEffect(", ")"]) =>
  `import { useCallback, useEffect } from "react";\nimport { useFocusEffect } from "expo-router";\nimport { usePull } from "./lateAnswer.fixture";\nexport { useCallback, useFocusEffect, useEffect };\nexport function useX(id: string, get: (x: string) => Promise<string>) {\n  const { value, ${name} } = usePull(id, get);\n  ${hook[0]}() => {\n    ${name}().catch((e) => console.error(e));\n  }, ${deps}${hook[1]};\n  return value;\n}\n`;
const guarded = (body, params = "isStale") =>
  `import { useEffect, useState } from "react";\nimport { useGuardedLoad } from "@/components/useGuardedLoad";\nexport function useX(id: string, get: (x: string) => Promise<string>) {\n  const [value, setValue] = useState("");\n  const load = useGuardedLoad(async (${params}) => {\n${body}\n  });\n  useEffect(() => {\n    void load();\n  }, [id]);\n  return value;\n}\n`;
const OPEN_PAGE = `${STEP}export { tap };\n`;
const HELPERS = "EXPO, loginExpo, loginAdmin, onTop, settles, pollUntil, pressByText";
const APP_PAGE = `${OPEN_PAGE}import { ${HELPERS} } from "./lib.mjs";\nexport { ${HELPERS} };\nawait loginExpo(page, "a");\n`;
const FIXTURES = `${ENGINE}export { assertRejects };\n`;
const FN = `${PROJECTS.functions}/_shared/cors.test.ts`;
const DAO = `${APPS[1]}/app/(admin)/accounting/dao/accounting.rpc.test.ts`;
const DOMAIN = `${APPS[1]}/app/(admin)/substitutes/domain/useSubstitutes.test.ts`;
const PAGE = `${APPS[1]}/app/(admin)/parents/page.tsx`;
const DRIVER = `${PROJECTS.drivers}/example-credit-note-flow.mjs`;
const CANARIES = [
  ...APPS.flatMap((app) => {
    const path = `${app}/lib/designTokens.drift.test.ts`;
    return [
      [path, QUERY, [FLOATING]],
      [path, SAVE, []],
      [path, QUERY.replace("  supabase", "  void supabase"), [VOID_SAVE]],
      [path, `${SAVE}export const go = () => {\n  void save();\n};\n`, [VOID_SAVE]],
      [path, `${SAVE.replace(/update\(.*?\)/, 'select("id")')}export const go = () => {\n  void save();\n};\n`, []],
      [path, "export const go = (onSave: () => Promise<void>) => {\n  void onSave();\n};\n", [VOID_SAVE]],
      [path, 'const post = async () => {\n  await fetch("/x", { method: "POST" });\n};\nexport const go = () => {\n  void post();\n};\n', [VOID_SAVE]],
      [path, `${SAVE}export const go = () => save().catch(() => {});\n`, [SWALLOWED]],
      [path, `${SAVE}export const go = () => save().then(() => 1, () => undefined);\n`, [SWALLOWED]],
      [path, `${SAVE}export async function go() {\n  try {\n    await save();\n  } catch {}\n}\n`, [SWALLOWED]],
      [path, `${SAVE}export const go = (show: (e: unknown) => void) => save().catch((e) => show(e));\n`, []],
      [path, `${SAVE.replace(/update\(.*?\)/, 'select("id")')}export const go = () => save().catch(() => {});\n`, []],
      [path, HOOK, [HOOKS]],
      ...LATE_HITS.map((src) => [path, src, [LATE]]),
      ...LATE_OK.map((src) => [path, src, []]),
    ];
  }),
  ...[
    [pulls("unguarded"), [LATE]],
    [pulls("unguarded", "[unguarded]", ["useFocusEffect(useCallback(", "))"]), [LATE]],
    [pulls("plain", "[id]"), [LATE]],
    [pulls("guarded"), []],
    [pulls("once"), []],
  ].map(([src, want]) => [`${APPS[1]}/lib/designTokens.drift.test.ts`, src, want]),
  [DAO, 'export const a = () => fetch("/api/a");\nexport const b = () => window.fetch("/api/b");\n', [BARE_FETCH, BARE_FETCH]],
  [DAO, 'import { apiFetch } from "@/lib/apiFetch";\nexport const a = () => apiFetch("/api/a", {});\n', []],
  [`${APPS[1]}/lib/designTokens.drift.test.ts`, 'export const a = () => fetch("/api/a");\n', []],
  [DOMAIN, guarded("    const v = await get(id);\n    if (isStale()) return;\n    setValue(v);"), []],
  [DOMAIN, guarded("    const v = await get(id);\n    if (!isStale()) setValue(v);"), []],
  [DOMAIN, guarded("    setValue(await get(id));", ""), [LATE]],
  [DOMAIN, guarded("    const v = await get(id);\n    if (isStale()) return;\n    setValue(await get(v));"), [LATE]],
  [DOMAIN, guarded("    await fill(isStale);").replace("  const load", "  async function fill(gone: () => boolean) {\n    if (!id) return setValue(\"\");\n    const v = await get(id);\n    if (gone()) return;\n    setValue(v);\n  }\n  const load"), []],
  [DOMAIN, LATE_OK[3], [GUARD]],
  [DOMAIN, LATE_OK[4], [GUARD, GUARD]],
  [PAGE, 'import { PageHeader } from "@/components/PageHeader";\nexport const P = () => <PageHeader title="Parents" subtitle="Everyone who pays you." />;\n', [SUBTITLE]],
  [PAGE, 'import { PageHeader } from "@/components/PageHeader";\nexport const P = ({ n }: { n: number }) => <PageHeader title="Parents" subtitle={`${n} families`} />;\n', []],
  [PAGE, 'export const P = () => <p>All assigned classes</p>;\n', ["swimsync/no-inline-explanation"]],
  [PAGE, 'import { InfoTip } from "@/components/ui/InfoTip";\nexport const P = () => <button><InfoTip about="A" text="B" /></button>;\n', ["swimsync/no-nested-info-tip"]],
  [FN, DEAD, [UNUSED]],
  [FN, `${ENGINE}db.from("students").delete().eq("id", "1");\nvoid db.rpc("app_now");\nassertRejects(() => Promise.reject());\n`, [FLOATING, FLOATING, FLOATING]],
  [FN, `${ENGINE}await db.from("students").delete().eq("id", "1");\nawait assertRejects(() => Promise.reject());\n`, []],
  [FN, 'export function f(db) {\n  db.from("students").insert({});\n}\n', [UNTYPED]],
  [DRIVER, `${STEP}page.click("a");\nvoid page.goto("/");\ntap(page.locator("a"));\nvoid tap(page.locator("a"));\n`, [UNTYPED, UNTYPED, FLOATING, FLOATING]],
  [DRIVER, `${STEP}await tap(page.locator("a"));\nawait page.evaluate((el) => {\n  el.click();\n});\n`, []],
  [DRIVER, 'export async function f(page) {\n  page.locator("a").click();\n  await page.click("b");\n}\n', [UNTYPED]],
  [FN, `${FIXTURES}await db.from("classes").update({ is_active: false }).eq("id", "1");\n`, [FIXTURE]],
  [FN, `${FIXTURES}export const { data } = await db.from("classes").insert({}).select("id").single();\n`, [FIXTURE]],
  [FN, `${FIXTURES}await Promise.all([db.from("classes").upsert({})]);\n`, [FIXTURE]],
  [FN, `${FIXTURES}export const { error } = await db.from("classes").insert({});\nawait db.from("classes").insert({}).throwOnError();\nexport const r = await db.from("classes").insert({});\n`, []],
  [DRIVER, `${OPEN_PAGE}await page.waitForFunction(() => !document.querySelector("a"));\nawait page.waitForFunction(() => {\n  const a = document.querySelector("a");\n  return !a || !a.checkVisibility();\n});\n`, [ABSENCE, ABSENCE]],
  [DRIVER, `${OPEN_PAGE}await page.waitForFunction(() => document.querySelectorAll("tr").length === 0);\n`, [ABSENCE]],
  [DRIVER, `${OPEN_PAGE}await page.waitForFunction(() => !!document.querySelector("a"));\nawait page.waitForFunction(() => document.querySelector("h1") && !document.querySelector("a"));\nawait page.waitForFunction(() => !location.pathname.includes("/login"));\n`, []],
  [DRIVER, `${APP_PAGE}export const n = await page.getByText("x").count();\nconst row = page.locator("tr");\nexport const m = await row.count();\nexport const v = page.getByText("x").filter({ visible: true });\n`, [ON_TOP, ON_TOP, ON_TOP]],
  [DRIVER, `${APP_PAGE}export const n = await onTop(page.getByText("x")).count();\nexport const m = await page.getByRole("button").count();\nawait loginAdmin(page, "a");\nexport const t = await page.getByText("x").count();\n`, []],
  [DRIVER, `export const a = 'input[placeholder="Emma Tan"]';\n`, [PLACEHOLDER]],
  [DRIVER, `export const a = 'input[placeholder="e.g. Emma Tan"]';\nexport const b = 'input[placeholder*="Emma Tan"]';\n`, []],
  [DRIVER, `${APP_PAGE}await tap(page.getByText("Save Attendance"), "Save");\nawait pollUntil(() => true);\nawait page.goto(EXPO);\n`, [RACE]],
  [DRIVER, `${APP_PAGE}await pressByText(page, "Save");\nawait settles(page, () => location.pathname === "/schedule");\nawait page.goto(EXPO);\nawait tap(page.getByText("Billing"));\nawait page.goto(EXPO);\n`, []],
  [DRIVER, `${APP_PAGE}await page.goto(EXPO);\nawait page.waitForTimeout(9000);\n`, [SLEEP]],
  [DRIVER, `${APP_PAGE}async function mark(p) {\n  await p.goto(EXPO);\n  await tap(p.locator("a"));\n}\nawait mark(page);\nawait page.waitForTimeout(3500);\n`, [SLEEP]],
  [DRIVER, `${APP_PAGE}await page.reload();\nawait page.waitForTimeout(1500);\nawait page.reload();\nawait page.waitForTimeout(3000); // sleep-ok: nothing changes on the page\n`, []],
  ["scripts/canary.mjs", DEAD, [UNUSED]],
];

function parseBaseline(text) {
  const rows = new Map();
  let rules = [];
  for (const line of text.split("\n").filter(Boolean)) {
    if (line.startsWith("# rules: ")) {
      rules = line.slice(9).split(" ");
      continue;
    }
    const [path, rule, count] = line.split("\t");
    if (!RULES.includes(rule) || !/^[1-9]\d*$/.test(count)) broken(`${BASELINE} has a bad row: ${line}`);
    rows.set(`${path}\t${rule}`, Number(count));
  }
  return { rows, rules };
}

function readBase() {
  const ref = process.env.RATCHET_BASE || "origin/main";
  let sha;
  try {
    sha = git("merge-base", ref, "HEAD").trim();
  } catch {
    broken(`cannot find where HEAD left ${ref}`);
  }
  const base = git("ls-tree", sha, "--", BASELINE) ? parseBaseline(git("show", `${sha}:${BASELINE}`)) : { rows: new Map(), rules: [] };
  const oldName = new Map();
  const moved = paths(git("diff", "--cached", "-M", "--diff-filter=R", "--name-status", "-z", sha));
  for (let i = 0; i < moved.length; i += 3) oldName.set(moved[i + 2], moved[i + 1]);
  return { ...base, oldName };
}

function raisesOf(next, base) {
  const out = [];
  for (const [key, count] of next) {
    const [path, rule] = key.split("\t");
    if (!base.rules.includes(rule)) continue;
    const was = base.rows.get(`${base.oldName.get(path) ?? path}\t${rule}`) ?? 0;
    if (count > was) out.push(`✗ ${path}: ${rule} may not rise, ${was} → ${count} — ${ADVICE[rule]}`);
  }
  return out;
}

const tracked = new Set(paths(git("ls-files", "--cached", "-z")));
const listed = staged
  ? paths(git("diff", "--cached", "--name-only", "--no-renames", "--diff-filter=d", "-z"))
  : paths(git("ls-files", "--cached", "--others", "--exclude-standard", "-z"));
const files = [...new Set(listed)].filter((p) => langOf(p) === "js" && (staged || existsSync(join(ROOT, p))));
if (!staged && files.length < FLOOR) broken(`scanned only ${files.length} JS/TS file(s), want at least ${FLOOR}`);

const AREAS = {
  ...Object.fromEntries(APPS.map((app) => [app, [app]])),
  [PROJECTS.functions]: ["SwimChapterAdmin"],
  [PROJECTS.drivers]: ["SwimChapterAdmin", PROJECTS.drivers],
};
const areaOf = (p) => Object.keys(AREAS).find((dir) => p.startsWith(`${dir}/`));
const areasHere = new Set(files.map(areaOf).filter(Boolean));
const missing = [...new Set([...areasHere].flatMap((area) => AREAS[area]))].filter((dir) => !existsSync(join(ROOT, dir, "node_modules")));
if (missing.length) {
  for (const dir of missing) console.error(`✗ ${dir}/node_modules is missing, and the typed rules need it — npm ci --prefix ${dir}`);
  process.exit(2);
}
if (areasHere.has(APPS[1]) && !tracked.has(PULL)) broken(`${PULL} is gone — the cross-file canaries need it`);
const hits = new Map();
for (const area of new Set([undefined, ...areasHere])) {
  for (const [path, src, want] of files.length ? CANARIES : []) {
    if (areaOf(path) !== area) continue;
    if (area && !tracked.has(path)) broken(`the canary file ${path} is gone — point CANARIES at another file nothing imports`);
    const got = (await lint(src, path)).map((m) => m.ruleId);
    if (got.join() !== want.join()) broken(`self-test: the ${path} canary gave [${got}], want [${want}]: ${src}`);
  }
  for (const path of files) {
    if (areaOf(path) !== area) continue;
    const src = staged ? git("show", `:${path}`) : readFileSync(join(ROOT, path), "utf8");
    for (const m of await lint(src, path)) {
      const key = `${path}\t${m.ruleId}`;
      hits.set(key, [...(hits.get(key) ?? []), m]);
    }
  }
  clearCaches();
  eslint = newLinter();
}
const base = readBase();

if (write) {
  const counts = new Map([...hits].map(([key, list]) => [key, list.length]));
  const raised = raisesOf(counts, base);
  if (raised.length) {
    for (const r of raised) console.error(r);
    process.exit(1);
  }
  const rows = [...counts].map(([key, count]) => `${key}\t${count}`).sort();
  writeFileSync(join(ROOT, BASELINE), [`# rules: ${RULES.join(" ")}`, ...rows].join("\n") + "\n");
  console.log(`✓ ${BASELINE} written: ${rows.length} row(s)`);
  process.exit(0);
}

if (staged ? !tracked.has(BASELINE) : !existsSync(join(ROOT, BASELINE))) broken(`${BASELINE} is missing`);
const now = parseBaseline(staged ? git("show", `:${BASELINE}`) : readFileSync(join(ROOT, BASELINE), "utf8"));
if (now.rules.join() !== RULES.join()) broken(`${BASELINE} lists other rules — scripts/check-lint.sh --write`);

const problems = raisesOf(now.rows, base);
for (const [key, list] of hits) {
  const [path, rule] = key.split("\t");
  const allowed = now.rows.get(key) ?? 0;
  if (list.length <= allowed) continue;
  problems.push(`✗ ${path}: ${rule} ${allowed} → ${list.length} — ${ADVICE[rule]}`);
  for (const m of list) problems.push(`    ${path}:${m.line}: ${m.message.split("\n")[0]}`);
}
const linted = new Set(files);
for (const [key, allowed] of now.rows) {
  const [path, rule] = key.split("\t");
  const count = hits.get(key)?.length ?? 0;
  const gone = staged ? !tracked.has(path) : !linted.has(path);
  if (gone || (linted.has(path) && count < allowed)) {
    problems.push(`✗ ${path}: ${rule} fell ${allowed} → ${count}, so lock it in — scripts/check-lint.sh --write, then git add ${BASELINE}`);
  }
}
for (const p of problems) console.log(p);
if (problems.length) process.exit(1);
const total = [...now.rows.values()].reduce((a, b) => a + b, 0);
console.log(`✓ lint: ${files.length} ${staged ? "staged " : ""}JS/TS file(s), no new hit; ${total} old one(s) in ${BASELINE}`);
