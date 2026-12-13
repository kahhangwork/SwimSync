import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ROOT, sqlNormalised, sqlCommentRanges, markerOf, commentsOf } from "./comments.mjs";

export function stripRanges(src, drop) {
  let out = src;
  for (const c of [...drop].sort((x, y) => y.range[0] - x.range[0])) {
    const [s, e] = c.range;
    const ls = out.lastIndexOf("\n", s - 1) + 1;
    let le = out.indexOf("\n", e); if (le < 0) le = out.length;
    const before = out.slice(ls, s), after = out.slice(e, le);
    if (!before.trim() && !after.trim()) out = out.slice(0, ls) + out.slice(Math.min(out.length, le + 1));
    else if (!after.trim()) out = out.slice(0, s).replace(/[ \t]+$/, "") + out.slice(e);
    else out = out.slice(0, s) + (/\s/.test(out[s - 1] ?? " ") || /\s/.test(out[e] ?? " ") ? "" : " ") + out.slice(e);
  }
  return out;
}

export function strip(src) {
  return stripRanges(src, sqlCommentRanges(src).filter((c) => !markerOf(c.body, "sql")));
}

export function stripSh(src) {
  return stripRanges(src, commentsOf(src, "x.sh", "sh").filter((c) => c.prose));
}

export function lineDiff(oldText, newText) {
  const a = oldText.split("\n"), b = newText.split("\n");
  const problems = [], review = [];
  let j = 0;
  for (let i = 0; i < a.length; i++) {
    const o = a[i];
    if (j < b.length && b[j] === o) { j++; continue; }
    const cut = o.indexOf("--");
    if (cut >= 0 && j < b.length && b[j] === o.slice(0, cut).replace(/[ \t]+$/, "")) {
      if (/['$]/.test(b[j])) review.push(`line ${i + 1}: kept prefix holds ' or $: ${b[j].trim()}`);
      j++; continue;
    }
    if (/^\s*(--.*)?$/.test(o)) continue;
    problems.push(`line ${i + 1}: changed or deleted beyond a -- comment: ${o.trim()}`);
  }
  if (j !== b.length) problems.push(`new text has ${b.length - j} line(s) the old text does not`);
  return { problems, review };
}

const CANARIES = [
  ["SELECT 'a--b';", "SELECT 'a';", false],
  ["SELECT E'\\'--';", "SELECT E'\\'';", false],
  ["SELECT $x$--$x$;", "SELECT $x$$x$;", false],
  ["SELECT 1; -- c", "SELECT 1;", true],
  ["SELECT now(); -- clock: stamp", "SELECT now();", "marker"],
  ["CREATE FUNCTION f() RETURNS int AS $$ BEGIN\n  -- inside\n  RETURN 1; END $$ LANGUAGE plpgsql;", "CREATE FUNCTION f() RETURNS int AS $$ BEGIN\n  RETURN 1; END $$ LANGUAGE plpgsql;", true],
  ["SELECT is($re$a -- b$re$, 'x');", "SELECT is($re$a $re$, 'x');", false],
];

export function selfTest() {
  const bad = [];
  for (const [a, b, want] of CANARIES) {
    const same = sqlNormalised(a) === sqlNormalised(b);
    if (want === "marker") {
      if (strip(a) !== a) bad.push(`strip removed a marker: ${JSON.stringify(a)}`);
      continue;
    }
    if (same !== want) bad.push(`compare ${JSON.stringify(a)} → ${JSON.stringify(b)}: got ${same ? "same" : "different"}`);
    if (want && sqlNormalised(strip(a)) !== sqlNormalised(a)) bad.push(`strip changed tokens: ${JSON.stringify(a)}`);
  }
  if (lineDiff("a -- x\nb", "a\nb").problems.length) bad.push("line-diff refused a pure -- deletion");
  if (!lineDiff("a /* x */\nb", "a\nb").problems.length) bad.push("line-diff accepted a /* */ deletion");
  return bad;
}

const show = (rev, path) => execFileSync("git", ["-C", ROOT, "show", `${rev}:${path}`], { encoding: "utf8", maxBuffer: 64 << 20 });

if (process.argv[1]?.endsWith("sql-strip.mjs")) {
  const [mode, ...rest] = process.argv.slice(2);
  const bad = selfTest();
  if (bad.length) { for (const b of bad) console.error(`✗ canary: ${b}`); process.exit(2); }
  if (mode === "compare") {
    const [base, head, ...paths] = rest;
    let differ = 0;
    for (const p of paths) {
      if (sqlNormalised(show(base, p)) !== sqlNormalised(show(head, p))) { differ++; console.log(`✗ SQL CHANGE beyond comments: ${p}`); }
    }
    if (!differ) console.log(`✓ ${paths.length} .sql file(s): token streams identical`);
    process.exit(differ ? 1 : 0);
  } else if (mode === "line-diff") {
    const [oldF, newF] = rest;
    const { problems, review } = lineDiff(readFileSync(oldF, "utf8"), readFileSync(newF, "utf8"));
    for (const p of problems) console.log(`✗ ${p}`);
    for (const r of review) console.log(`? ${r}`);
    process.exit(problems.length ? 1 : review.length ? 3 : 0);
  } else if (mode === "strip") {
    process.stdout.write(strip(readFileSync(rest[0], "utf8")));
  } else if (mode === "strip-sh") {
    process.stdout.write(stripSh(readFileSync(rest[0], "utf8")));
  } else if (mode === "self-test") {
    console.log("✓ sql-strip canaries");
  } else {
    console.error("usage: sql-strip.mjs compare <base> <head> <path>… | line-diff <old> <new> | strip <file> | self-test");
    process.exit(2);
  }
}
