import { execFileSync } from "node:child_process";
import { ROOT, commentsOf, langOf, selfTest, exceptionProblem } from "./comments.mjs";
import { foldMoves } from "./folder-names.mjs";

const REQUIRED = new Set(["shebang", "clock-pinnable", "clock-own-literal"]);
const [base, head = "HEAD"] = process.argv.slice(2);
if (!base) { console.error("usage: comment-ratchet.mjs <base> [<head>]"); process.exit(2); }

const canaries = selfTest();
if (canaries.length) { for (const c of canaries) console.error(`✗ lexer canary: ${c}`); process.exit(2); }

const git = (...a) => execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", maxBuffer: 64 << 20 });
const show = (rev, p) => { try { return git("show", `${rev}:${p}`); } catch { return null; } };
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Singapore" }).format(new Date());

const fails = [];
let files = 0, markersBase = 0, markersHead = 0;
const rows = git("diff", "--no-renames", "--name-status", base, head).split("\n").filter(Boolean).map((r) => r.split("\t"));
for (const [status, path, was = path] of foldMoves(rows)) {
  if (status === "D") continue;
  const lang = langOf(path);
  if (!lang) continue;
  if (path.startsWith("supabase/migrations/") && status !== "A") continue;
  files++;
  const after = commentsOf(show(head, path) ?? "", path, lang);
  const before = status === "A" ? [] : commentsOf(show(base, was) ?? "", path, lang);
  const prose = (cs) => cs.filter((c) => c.prose).length;
  const optOuts = (cs) => cs.filter((c) => c.marker && c.marker !== "comment-ok" && !REQUIRED.has(c.marker)).length;
  if (prose(after) > prose(before)) {
    const first = after.find((c) => c.prose);
    fails.push(`${path}: prose comments ${prose(before)} → ${prose(after)} (first at line ${first?.line}). Delete them, or make the rule a check.`);
  }
  if (!path.startsWith("supabase/migrations/")) {
    markersBase += optOuts(before);
    markersHead += optOuts(after);
  }
  for (const c of after.filter((k) => k.marker === "comment-ok")) {
    const why = exceptionProblem(c.body, today);
    if (why) fails.push(`${path}:${c.line}: comment-ok exception ${why}`);
  }
}
if (markersHead > markersBase) {
  fails.push(`opt-out markers in the changed files rose ${markersBase} → ${markersHead}: an opt-out is a hole in a check — fix the line instead`);
}

let expiredElsewhere = 0;
try {
  for (const line of git("grep", "-n", "comment-ok:", head, "--").split("\n").filter(Boolean)) {
    const body = line.slice(line.indexOf("comment-ok:"));
    if (/ — until (\d{4}-\d{2}-\d{2}) /.exec(body)?.[1] < today) expiredElsewhere++;
  }
} catch {}

for (const f of fails) console.log(`✗ ${f}`);
if (expiredElsewhere) console.log(`  note: ${expiredElsewhere} expired comment-ok exception(s) in the tree (fail only when their file is changed)`);
if (fails.length) process.exit(1);
console.log(`✓ comment ratchet: ${files} changed file(s), no prose comment added, opt-out markers ${markersBase} → ${markersHead}`);
