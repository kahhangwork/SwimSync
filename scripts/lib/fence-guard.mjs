import { execFileSync } from "node:child_process";
import { readFileSync, appendFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { ROOT, langOf, selfTest as lexerSelfTest } from "./comments.mjs";
import { fenceBlocks, selfTest, loadRulings, RULINGS_PATH, RULING_VERDICTS } from "./fences.mjs";
import { foldMoves, nowNamed } from "./folder-names.mjs";

const USAGE = `usage:
  fence-guard.mjs diff <base> [<head>]   every fence block removed between base and head must be closed
  fence-guard.mjs open <path-prefix>…    list open fence blocks in the working tree (Phase 4 refusals); exit 1 if any
  fence-guard.mjs classes <path-prefix> [<n>=5]          open uncited PLAIN blocks per class, with a sample of n
  fence-guard.mjs rule <path-prefix> <class> <verdict>   record every open uncited PLAIN block of that class as closed (restates | mapped)
  fence-guard.mjs loud <path-prefix>                     every open uncited LOUD block, in full, with its key
  fence-guard.mjs close <key> <verdict> <note>           record one open block as closed (restates | mapped | enforced)`;

const [mode, ...args] = process.argv.slice(2);
const bad = [...lexerSelfTest(), ...selfTest()];
if (bad.length) { for (const b of bad) console.error(`✗ canary: ${b}`); process.exit(2); }
loadRulings();

const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", maxBuffer: 64 << 20 });
const show = (rev, p) => { try { return git("show", `${rev}:${p}`); } catch { return ""; } };
const line = (b) => `${b.path}:${b.start} [${b.key.split("#")[1]}] ${b.why}\n      ${b.body.slice(0, 160)}`;

function openIn(prefix) {
  return git("ls-files", "--", prefix).split("\n").filter((p) => p && langOf(p) && !p.startsWith("supabase/migrations/"))
    .flatMap((p) => fenceBlocks(readFileSync(join(ROOT, p), "utf8"), p).filter((b) => b.open));
}

function sample(bs, n) {
  const step = Math.max(1, Math.floor(bs.length / n));
  return bs.filter((_, i) => i % step === 0).slice(0, n);
}

if (mode === "diff" && args[0]) {
  const [base, head = "HEAD"] = args;
  const fails = [];
  let removed = 0;
  const textOf = (b) => b.key.slice(b.key.lastIndexOf("#") + 1);
  const bump = (m, k, d) => m.set(k, (m.get(k) ?? 0) + d);
  const rows = foldMoves(git("diff", "--no-renames", "--name-status", base, head).split("\n").filter(Boolean).map((r) => r.split("\t")));
  const moved = new Map();
  const gone = [];
  for (const [status, path, was = path] of rows) {
    if (!langOf(path)) continue;
    const after = new Map();
    if (status !== "D") for (const b of fenceBlocks(show(head, path), nowNamed(path))) bump(after, textOf(b), 1);
    if (status !== "A") for (const b of fenceBlocks(show(base, was), nowNamed(path))) {
      if ((after.get(textOf(b)) ?? 0) > 0) { bump(after, textOf(b), -1); continue; }
      gone.push(b);
    }
    for (const [k, n] of after) if (n > 0) bump(moved, k, n);
  }
  for (const b of gone) {
    if ((moved.get(textOf(b)) ?? 0) > 0) { bump(moved, textOf(b), -1); continue; }
    removed++;
    if (b.open) fails.push(b);
  }
  if (fails.length) {
    for (const b of fails) console.error(`✗ open fence removed: ${line(b)}`);
    console.error(`✗ fence guard: ${fails.length} open fence block(s) removed or edited. Restore them, or close them first (COMMENT_PURGE_PLAN RISK 2).`);
    process.exit(1);
  }
  console.log(`✓ fence guard: ${removed} fence block(s) removed, all closed`);
} else if (mode === "open" && args.length) {
  const files = git("ls-files", "--", ...args).split("\n").filter((p) => p && langOf(p) && !p.startsWith("supabase/migrations/"));
  const open = files.flatMap((p) => fenceBlocks(readFileSync(join(ROOT, p), "utf8"), p).filter((b) => b.open));
  for (const b of open) console.log(line(b));
  console.log(`${open.length} open fence block(s) in ${files.length} file(s)`);
  process.exit(open.length ? 1 : 0);
} else if (mode === "classes" && args[0]) {
  const [prefix, n = "5"] = args;
  const by = new Map();
  for (const b of openIn(prefix).filter((x) => !x.cites.length && !x.loud)) by.set(b.kclass, [...(by.get(b.kclass) ?? []), b]);
  for (const [k, bs] of [...by].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`\n## ${k} — ${bs.length} block(s)`);
    for (const b of sample(bs, Number(n))) console.log(`- ${b.path}:${b.start} — ${b.body.slice(0, 240)}`);
  }
} else if (mode === "loud" && args[0]) {
  for (const b of openIn(args[0]).filter((x) => !x.cites.length && x.loud)) console.log(`\n### ${b.key}\n${b.path}:${b.start}-${b.end}\n${b.body}`);
} else if (mode === "close" && args.length === 3 && RULING_VERDICTS.has(args[1]) && args[2].trim()) {
  const [key, verdict, note] = args;
  const path = key.slice(0, key.lastIndexOf("#"));
  const hit = langOf(path) && fenceBlocks(readFileSync(join(ROOT, path), "utf8"), path).find((b) => b.key === key && b.open);
  if (!hit) { console.error(`✗ ${key} is not an open fence block in the working tree`); process.exit(1); }
  if (!existsSync(join(ROOT, RULINGS_PATH))) appendFileSync(join(ROOT, RULINGS_PATH), "key\tverdict\tclass\n");
  appendFileSync(join(ROOT, RULINGS_PATH), `${key}\t${verdict}\t${note.replace(/[\t\n]/g, " ")}\n`);
  console.log(`${key} recorded as ${verdict}`);
} else if (mode === "rule" && args.length === 3 && RULING_VERDICTS.has(args[2]) && args[2] !== "enforced") {
  const [prefix, kclass, verdict] = args;
  const bs = openIn(prefix).filter((b) => !b.cites.length && !b.loud && b.kclass === kclass);
  if (!existsSync(join(ROOT, RULINGS_PATH))) appendFileSync(join(ROOT, RULINGS_PATH), "key\tverdict\tclass\n");
  appendFileSync(join(ROOT, RULINGS_PATH), bs.map((b) => `${b.key}\t${verdict}\t${kclass}\n`).join(""));
  console.log(`${bs.length} block(s) of ${kclass} under ${prefix} recorded as ${verdict}`);
} else {
  console.error(USAGE);
  process.exit(2);
}
