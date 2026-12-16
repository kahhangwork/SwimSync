import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, langOf } from "./comments.mjs";
import { TYPED_APPS } from "../../tools/eslint/lint.config.mjs";

const BASELINE = "scripts/lint-baseline.tsv";
const FLOOR = 1000;
const HOOKS = "react-hooks/rules-of-hooks";
const UNUSED = "@typescript-eslint/no-unused-vars";
const FLOATING = "@typescript-eslint/no-floating-promises";
const ADVICE = {
  [HOOKS]: "call every hook at the top level of a component or hook, before any early return",
  [UNUSED]: "delete it, or start the name with _ if a signature needs it",
  [FLOATING]: "await it and read its error; a Supabase query that nobody awaits is never sent. Write `void load()` only for a call that handles its own failure",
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

const { ESLint } = createRequire(join(ROOT, "tools/eslint/package.json"))("eslint");
const eslint = new ESLint({
  cwd: ROOT,
  overrideConfigFile: join(ROOT, "tools/eslint/lint.config.mjs"),
  allowInlineConfig: false,
});

async function lint(src, path) {
  const [result] = await eslint.lintText(src, { filePath: join(ROOT, path), warnIgnored: true });
  const other = result?.messages.find((m) => !RULES.includes(m.ruleId));
  if (!result || other) broken(`ESLint cannot lint ${path}: ${other?.message ?? "no result"}`);
  return result.messages;
}

const QUERY = `import { supabase } from "@/lib/supabase";\nexport async function save() {\n  /* eslint-disable */\n  supabase.from("students").update({ full_name: "x" }).eq("id", "1");\n}\n`;
const HOOK = `import { useState } from "react";\nexport function useX(on: boolean) {\n  if (on) return 1;\n  return useState(0)[0];\n}\n`;
const DEAD = `import { readFileSync } from "node:fs";\nexport const a = (_b) => 1;\n`;
const CANARIES = [
  ...TYPED_APPS.flatMap((app) => [
    [`${app}/lib/designTokens.drift.test.ts`, QUERY, [FLOATING]],
    [`${app}/lib/designTokens.drift.test.ts`, QUERY.replace("  supabase", "  await supabase"), []],
    [`${app}/lib/designTokens.drift.test.ts`, HOOK, [HOOKS]],
  ]),
  ["supabase/functions/canary/index.ts", DEAD, [UNUSED]],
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

const typedApp = (p) => TYPED_APPS.find((app) => p.startsWith(`${app}/`) && /\.tsx?$/.test(p));
const appsHere = new Set(files.map(typedApp).filter(Boolean));
for (const app of appsHere) {
  if (existsSync(join(ROOT, app, "node_modules"))) continue;
  console.error(`✗ ${app}/node_modules is missing, and the typed rule needs it — npm ci --prefix ${app}`);
  process.exit(2);
}
if (files.length) {
  for (const [path, src, want] of CANARIES) {
    if (typedApp(path) && !appsHere.has(typedApp(path))) continue;
    if (typedApp(path) && !tracked.has(path)) broken(`the canary file ${path} is gone — point CANARIES at another test file`);
    const got = (await lint(src, path)).map((m) => m.ruleId);
    if (got.join() !== want.join()) broken(`self-test: the ${path} canary gave [${got}], want [${want}]`);
  }
}

const hits = new Map();
for (const path of files) {
  const src = staged ? git("show", `:${path}`) : readFileSync(join(ROOT, path), "utf8");
  for (const m of await lint(src, path)) {
    const key = `${path}\t${m.ruleId}`;
    hits.set(key, [...(hits.get(key) ?? []), m]);
  }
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
