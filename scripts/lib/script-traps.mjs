import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, commentsOf } from "./comments.mjs";
import { foldMoves } from "./folder-names.mjs";

const DRIVERS = ".claude/skills/run-ui-playwright/drivers";

export const RULES = {
  "driver-exit": "a driver with no non-zero process.exit, or with an empty catch, reports green whatever happens — exit 1 on any failed check and never swallow an error (§7.79)",
  "zero-check-exit": "this exit passes when zero checks ran — require results.length > 0 as well (§7.79)",
  "login-verdict": "an appLoginDies() result read without loginVerdictDetail() turns a login form that never loaded into a FAIL — print CANNOT SAY (§7.262)",
  "fixture-write-unread": "a supabase write whose { error } is never read lets a failed fixture pass as set up — destructure error and throw on it (§7.251)",
  "pipe-verdict": "a check piped to tail/head reports the last line, not the verdict — gate on its exit code ($? under pipefail) (§7.393)",
  "guard-floor": "a check with no exit-2 path cannot say it scanned nothing — print what it scanned and exit 2 below a floor (§7.309)",
  "red-proof": "a commit that adds a test must say how it was proven red on the unfixed code (\"proven red …\" in the message) (§7.25)",
  "test-commit-touches-app": "a test/ci/docs commit changes shipped app or function code — a mutation proof left in place ships on the next push to main (§7.276)",
};

export function blank(src, path, lang) {
  let out = src;
  for (const c of commentsOf(src, path, lang)) {
    if (c.kind === "Shebang") continue;
    const [s, e] = c.range;
    out = out.slice(0, s) + out.slice(s, e).replace(/[^\n]/g, " ") + out.slice(e);
  }
  return out;
}

const lineAt = (src, off) => src.slice(0, off).split("\n").length;

export function scanDriver(raw, path) {
  const src = blank(raw, path, "js");
  const hits = [];
  const hit = (rule, off) => hits.push({ rule, line: lineAt(src, off) });
  const isVerify = /(^|\/)verify-[^/]+\.mjs$/.test(path);
  if (isVerify) {
    const exits = [...src.matchAll(/\bprocess\.exit\(([^;]*)\)/g)];
    const nonZero = exits.some((m) => /\b[1-9]\b/.test(m[1])) || /\bprocess\.exitCode\s*=\s*[1-9]\b/.test(src);
    if (!nonZero) hit("driver-exit", exits[0]?.index ?? 0);
    for (const m of src.matchAll(/\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g)) hit("driver-exit", m.index);
    const verdict = exits.filter((m) => /\?/.test(m[1]));
    for (const m of verdict) if (!/\.length\s*>\s*0|\.length\s*>=\s*1|\.every\(/.test(m[1])) hit("zero-check-exit", m.index);
    if (/\bappLoginDies\b/.test(src) && !/\bloginVerdictDetail\(/.test(src)) hit("login-verdict", src.search(/\bappLoginDies\b/));
  }
  for (const m of src.matchAll(/\.(insert|update|upsert|delete)\(/g)) {
    const from = src.lastIndexOf(".from(", m.index);
    if (from < 0 || /[;]/.test(src.slice(from, m.index))) continue;
    const start = Math.max(src.lastIndexOf("\n", from) + 1, src.lastIndexOf(";", from) + 1);
    const head = src.slice(start, m.index);
    if (/\bsql\(|`/.test(head)) continue;
    const destructure = /\b(?:const|let)\s*\{([^}]*)\}\s*=\s*await\b/.exec(head);
    if (!/\bawait\b/.test(head) || (destructure && /\berror\b/.test(destructure[1]))) {
      if (destructure) {
        const name = /\berror\s*:\s*(\w+)/.exec(destructure[1])?.[1] ?? "error";
        const rest = src.slice(m.index, m.index + 1500);
        if (new RegExp(`\\b${name}\\b[^;]*\\bthrow\\b|if\\s*\\(\\s*${name}\\s*\\)|\\b${name}\\s*\\?|check\\([^;]*\\b${name}\\b`).test(rest)) continue;
      } else continue;
    }
    if (/\.then\(|\.catch\(/.test(src.slice(m.index, m.index + 300).split(";")[0])) continue;
    hit("fixture-write-unread", start + head.search(/\S/));
  }
  return hits;
}

export function scanShell(raw, path) {
  const lang = path.endsWith(".sh") ? "sh" : null;
  const src = lang ? blank(raw, path, "sh") : raw;
  const hits = [];
  if (/\bpipefail\b/.test(src) && path.endsWith(".sh")) return hits;
  for (const m of src.matchAll(/\bcheck-[a-z0-9-]+\.(?:sh|mjs)\b[^|\n]*\|\s*(?:tail|head)\b/g)) hits.push({ rule: "pipe-verdict", line: lineAt(src, m.index) });
  return hits;
}

export function scanGuard(raw, path) {
  const exec = /\bexec\s+node\b.*\/lib\/([\w-]+\.mjs)"/.exec(raw);
  const body = exec && existsSync(join(ROOT, "scripts/lib", exec[1])) ? readFileSync(join(ROOT, "scripts/lib", exec[1]), "utf8") : raw;
  return /\bexit\s+2\b|process\.exit\(\s*2\s*\)/.test(body) ? [] : [{ rule: "guard-floor", line: 1 }];
}

const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", maxBuffer: 64 << 20 });
const TEST_FILE = /(\.test\.(tsx?|sql)$|\/test\/[^/]+\.test\.ts$|\/drivers\/verify-[^/]+\.mjs$|\/drivers\/check-[^/]+\.sh$|^scripts\/check-[^/]+\.sh$)/;
const SHIPPED = /^Swim(?:Sync|Chapter)(?:App|Admin)\/(?!.*\.test\.tsx?$).*\.(tsx?|css|js|mjs)$|^supabase\/functions\/(?!.*\/test\/)(?!.*\.test\.ts$)(?!.*test-helpers\.ts$).*\.ts$/;

export function commitHits(subject, body, rows) {
  const hits = [];
  const changes = foldMoves(rows);
  const added = changes.filter(([s, p]) => s === "A" && TEST_FILE.test(p));
  if (added.length && !/proven[- ]red|red[- ]proof|proven .{0,40}\bred\b|\bred (?:on|with|against|without|before)\b/i.test(`${subject}\n${body}`)) hits.push({ rule: "red-proof", detail: added.map(([, p]) => p).join(", ") });
  if (/^(test|ci|docs)(\(|:)/.test(subject)) {
    const shipped = changes.filter(([s, p]) => s !== "D" && SHIPPED.test(p) && !/(^|\/)(vitest|jest)\.config\.|\.drift\.test\./.test(p));
    if (shipped.length) hits.push({ rule: "test-commit-touches-app", detail: shipped.map(([, p]) => p).join(", ") });
  }
  return hits;
}

export function rangeHits(base, head = "HEAD") {
  const out = [];
  let shas = [];
  try { shas = git("rev-list", "--no-merges", `${base}..${head}`).split("\n").filter(Boolean); } catch { return null; }
  for (const sha of shas) {
    const subject = git("log", "-1", "--format=%s", sha).trim();
    const body = git("log", "-1", "--format=%b", sha);
    const changes = git("diff-tree", "--no-commit-id", "--no-renames", "--name-status", "-r", sha).split("\n").filter(Boolean).map((l) => l.split("\t"));
    for (const h of commitHits(subject, body, changes)) out.push({ ...h, sha: sha.slice(0, 8), subject });
  }
  return out;
}

export function counts() {
  const res = new Map();
  const add = (f, rule, line) => { const k = `${f}\t${rule}`; if (!res.has(k)) res.set(k, []); res.get(k).push(line); };
  const tracked = git("ls-files", DRIVERS, "docs/refactor", "scripts", ".claude").split("\n").filter(Boolean);
  for (const f of tracked) {
    if (!existsSync(join(ROOT, f)) || f.includes("node_modules/")) continue;
    const raw = readFileSync(join(ROOT, f), "utf8");
    if ((f.startsWith(`${DRIVERS}/`) && f.endsWith(".mjs")) || /^docs\/refactor\/[^/]+\.mjs$/.test(f)) for (const h of scanDriver(raw, f)) add(f, h.rule, h.line);
    if (/\.(sh|md)$/.test(f)) for (const h of scanShell(raw, f)) add(f, h.rule, h.line);
    if (/^scripts\/check-[^/]+\.sh$/.test(f) || new RegExp(`^${DRIVERS.replace(/\./g, "\\.")}/check-[^/]+\\.sh$`).test(f)) for (const h of scanGuard(raw, f)) add(f, h.rule, h.line);
  }
  return res;
}

const CANARIES = [
  ["driver-exit", () => scanDriver("try { await go(); } catch (e) { console.log(e); }\nconsole.log('done');", `${DRIVERS}/verify-x.mjs`)],
  ["driver-exit", () => scanDriver("try { await go(); } catch {}\nprocess.exit(failed ? 1 : 0);", `${DRIVERS}/verify-x.mjs`)],
  ["zero-check-exit", () => scanDriver("process.exit(passed === results.length ? 0 : 1);", `${DRIVERS}/verify-x.mjs`)],
  ["login-verdict", () => scanDriver("const died = await appLoginDies(page, e);\ncheck(died === true, 'x', died);\nprocess.exit(results.length > 0 && failed === 0 ? 0 : 1);", `${DRIVERS}/verify-x.mjs`)],
  ["fixture-write-unread", () => scanDriver("await svc.from(\"students\").delete().eq(\"id\", x);", `${DRIVERS}/verify-x.mjs`)],
  ["fixture-write-unread", () => scanDriver("const { data } = await svc.from(\"t\").insert({ a: 1 }).select().single();", `${DRIVERS}/verify-x.mjs`)],
  ["pipe-verdict", () => scanShell("#!/usr/bin/env bash\nscripts/check-db-any.sh | tail -1\n", "scripts/x.sh")],
  ["guard-floor", () => scanGuard("#!/usr/bin/env bash\necho ok\n", "scripts/check-x.sh")],
  ["red-proof", () => commitHits("test: add x", "adds a test", [["A", "SwimChapterAdmin/lib/x.test.ts"]])],
  ["test-commit-touches-app", () => commitHits("test(app): x", "proven red", [["M", "SwimChapterApp/lib/attendanceBulk.ts"], ["A", "SwimChapterApp/lib/x.test.ts"]])],
];
const CLEAN = [
  () => scanDriver("const { error } = await svc.from(\"t\").insert({ a: 1 });\nif (error) throw error;\nconst { error: e2 } = await svc.from(\"t\").delete().eq(\"id\", 1);\nif (e2) throw e2;\n// await svc.from(\"t\").delete();\nprocess.exit(results.length > 0 && passed === results.length ? 0 : 1);", `${DRIVERS}/verify-x.mjs`),
  () => scanShell("#!/usr/bin/env bash\nset -o pipefail\nscripts/check-db-any.sh | tail -1\n", "scripts/x.sh"),
  () => scanShell("#!/usr/bin/env bash\n# scripts/check-db-any.sh | tail -1\n", "scripts/y.sh"),
  () => commitHits("test(pgtap): x", "Proven red by dropping the GRANT.", [["A", "supabase/tests/x.test.sql"], ["M", "SwimChapterApp/lib/x.test.ts"]]),
  () => commitHits("feat(app): x", "no test", [["M", "SwimChapterApp/lib/attendanceBulk.ts"]]),
];

export function selfTest() {
  const bad = [];
  for (const [rule, run] of CANARIES) if (!run().some((h) => h.rule === rule)) bad.push(`canary for ${rule} did not fire`);
  for (const run of CLEAN) for (const h of run()) bad.push(`clean sample fired ${h.rule}`);
  return bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const BASE = join(ROOT, "scripts/script-trap-baseline.tsv");
  const argv = process.argv.slice(2);
  const broken = selfTest();
  if (broken.length) { for (const b of broken) console.error(`✗ ${b}`); process.exit(2); }
  const now = counts();
  const drivers = git("ls-files", `${DRIVERS}/verify-*.mjs`).split("\n").filter(Boolean).length;
  if (drivers < 50) { console.error(`✗ found ${drivers} drivers (need ≥50) — the check is broken`); process.exit(2); }
  const base = new Map();
  if (existsSync(BASE)) for (const l of readFileSync(BASE, "utf8").split("\n").filter(Boolean)) {
    const [file, rule, c] = l.split("\t");
    base.set(`${file}\t${rule}`, Number(c));
  }
  const over = [...now].filter(([k, l]) => l.length > (base.get(k) ?? 0));
  if (argv[0] === "--write") {
    if (over.length && existsSync(BASE)) { for (const [k, l] of over) console.error(`✗ refusing to raise ${k.replace("\t", " ")}: ${base.get(k) ?? 0} → ${l.length}`); process.exit(1); }
    const rows = [...now].map(([k, l]) => `${k}\t${l.length}`).sort();
    writeFileSync(BASE, rows.join("\n") + (rows.length ? "\n" : ""));
    console.log(`✓ baseline rewritten: ${rows.length} rows`);
    process.exit(0);
  }
  let fail = 0;
  for (const [k, lines] of over) {
    const [file, rule] = k.split("\t");
    console.log(`✗ ${file}: ${rule} ${base.get(k) ?? 0} → ${lines.length} (lines ${lines.join(", ")})\n    ${RULES[rule]}`);
    fail = 1;
  }
  const rangeBase = process.env.RATCHET_BASE || "origin/main";
  const range = rangeHits(rangeBase);
  if (range === null) { console.error(`✗ cannot read the range ${rangeBase}..HEAD — the check is broken`); process.exit(2); }
  for (const h of range) {
    console.log(`✗ ${h.sha} "${h.subject}": ${h.rule} — ${h.detail}\n    ${RULES[h.rule]}`);
    fail = 1;
  }
  if (fail) process.exit(1);
  const total = [...now.values()].reduce((a, l) => a + l.length, 0);
  console.log(`✓ script traps: ${drivers} drivers, ${total} baselined hit(s), none new; ${rangeBase}..HEAD commits clean`);
}
