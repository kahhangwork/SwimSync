import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { ROOT, commentsOf, exceptionProblem, langOf, selfTest } from "./comments.mjs";

const FIRST_CLEAN_MIGRATION = "20261213000100";
const FLOOR = { js: 1000, sql: 100, sh: 40 };
const RAW_CLOCK =
  /(^|[^a-z0-9_])(now\s*\(\s*\)|(current_date|current_timestamp|current_time|localtimestamp|clock_timestamp|statement_timestamp|transaction_timestamp)(?![a-z0-9_]))|'now'|'today'/i;
const UTC_DATE_CAST = /(_at|app_now\s*\(\s*\))\s*\)?\s*::\s*date(?![a-z0-9_])/i;
const MIGRATION_MARKERS = new Set(["clock-stamp", "clock-real", "comment-ok"]);
const RULE = "swimsync/no-comments";
const ADVICE = "Delete it, or make the rule it states a check.";

const args = process.argv.slice(2);
const staged = args.includes("--staged");
if (args.some((a) => a !== "--staged")) {
  console.error("usage: no-comments.mjs [--staged]");
  process.exit(2);
}

const git = (...a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 256 << 20 });
const broken = (why) => {
  console.error(`✗ no-comments is broken: ${why}`);
  process.exit(2);
};

const isMigration = (p) => p.startsWith("supabase/migrations/");
const inForce = (p) => !isMigration(p) || basename(p).slice(0, 14) >= FIRST_CLEAN_MIGRATION;

const codeBefore = (src, c) => src.slice(src.lastIndexOf("\n", c.range[0] - 1) + 1, c.range[0]);

function problemsOf(src, path, lang) {
  const out = [];
  for (const c of commentsOf(src, path, lang)) {
    const at = (why) => out.push({ path, line: c.line, why });
    if (c.prose) at(`prose comment. ${ADVICE}`);
    else if (c.marker === "comment-ok") {
      const why = exceptionProblem(c.body);
      if (why) at(`comment-ok exception ${why}`);
    } else if (lang === "sql" && c.marker === "sg-date-ok") {
      if (!UTC_DATE_CAST.test(codeBefore(src, c))) at(`the marker sg-date-ok is on a line that casts no timestamp to ::date, so it is prose. ${ADVICE}`);
    } else if (isMigration(path)) {
      const code = codeBefore(src, c);
      if (!MIGRATION_MARKERS.has(c.marker)) at(`the marker ${c.marker} has no meaning in a migration. ${ADVICE}`);
      else if (!RAW_CLOCK.test(code)) at(`the marker ${c.marker} is on a line that reads no raw clock, so it is prose. ${ADVICE}`);
    }
  }
  return out;
}

const bad = selfTest();
const M = "supabase/migrations/99999999999999_canary.sql";
for (const [path, src, want] of [
  [M, "SELECT now(); -- clock-real: delivery window", 0],
  [M, "SELECT now(); -- clock: stamp", 0],
  [M, "SELECT 1; -- clock-real: a story", 1],
  [M, "-- clock: stamp\nSELECT now();", 1],
  [M, "SELECT 1; -- sept-ok: a story", 1],
  [M, "SELECT 1; -- a story", 1],
  [M, "SELECT 1; /* clock-real: now() is a story */", 1],
  [M, "SELECT x.deactivated_at::date; -- sg-date-ok: deactivated_at is a date column", 0],
  [M, "SELECT 1; -- sg-date-ok: a story", 1],
  [M, "SELECT now(); -- sg-date-ok: a story", 1],
  [M, "SELECT x.deactivated_at::date; -- sg-date-ok:", 1],
  [M, "SELECT x.deactivated_at::date; -- clock: stamp", 1],
  ["supabase/tests/canary.test.sql", "SELECT 1; -- sg-date-ok: a story", 1],
]) {
  const got = problemsOf(src, path, langOf(path)).length;
  if (got !== want) bad.push(`${path}: ${JSON.stringify(src)} → ${got} problem(s), want ${want}`);
}
if (bad.length) broken(`self-test: ${bad.join("; ")}`);

const { ESLint } = createRequire(join(ROOT, "tools/eslint/package.json"))("eslint");
const eslint = new ESLint({
  cwd: ROOT,
  overrideConfigFile: join(ROOT, "tools/eslint/eslint.config.mjs"),
  allowInlineConfig: false,
});
async function lint(src, path) {
  const [result] = await eslint.lintText(src, { filePath: join(ROOT, path), warnIgnored: true });
  const ignored = result?.messages.find((m) => !m.ruleId && m.severity === 1);
  if (!result || ignored) broken(`ESLint does not cover ${path}: add it to tools/eslint/eslint.config.mjs`);
  return result.messages
    .filter((m) => m.severity === 2)
    .map((m) => ({ path, line: m.line, why: m.ruleId === RULE ? m.message : `${m.ruleId ?? "parse error"}: ${m.message}` }));
}
for (const path of ["SwimChapterAdmin/lib/a.ts", "SwimChapterApp/lib/a.tsx", "supabase/functions/a/index.ts", "scripts/a.mjs"]) {
  const found = await lint("/* eslint-disable */\n// !/ a story\nexport const a = 1;\n", path);
  if (found.length !== 2) broken(`self-test: ESLint found ${found.length} problem(s) in the ${path} canary, want 2`);
}

const list = staged
  ? git("diff", "--cached", "--name-only", "--no-renames", "--diff-filter=d", "-z")
  : git("ls-files", "--cached", "--others", "--exclude-standard", "-z");
const read = (p) => (staged ? git("show", `:${p}`) : readFileSync(join(ROOT, p), "utf8"));

const counts = { js: 0, sql: 0, sh: 0 };
const problems = [];
for (const path of new Set(list.split("\0").filter(Boolean))) {
  const lang = langOf(path);
  if (!lang || !inForce(path) || (!staged && !existsSync(join(ROOT, path)))) continue;
  counts[lang]++;
  problems.push(...(lang === "js" ? await lint(read(path), path) : problemsOf(read(path), path, lang)));
}
for (const [lang, floor] of Object.entries(FLOOR)) {
  if (!staged && counts[lang] < floor) broken(`scanned only ${counts[lang]} ${lang} file(s), want at least ${floor}`);
}

for (const p of problems) console.log(`✗ ${p.path}:${p.line}: ${p.why}`);
if (problems.length) process.exit(1);
console.log(`✓ no comments: ${counts.js} JS/TS (ESLint), ${counts.sql} SQL and ${counts.sh} shell ${staged ? "staged " : ""}file(s)`);
