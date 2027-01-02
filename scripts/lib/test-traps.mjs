import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, commentsOf } from "./comments.mjs";

export const RULES = {
  "page-keyed-scan": "a source scan keyed on page.tsx loses every file a page decomposes into — walk every non-test .tsx under the route (§7.248, §7.233)",
  "not-tobe-absent": "expect(x?.y).not.toBe(v) passes when the key is ABSENT — assert toEqual on the whole entry (§7.312)",
  "spy-clear-in-beforeeach": "vitest 4 re-raises a returned rejection when a spy is cleared — count calls as a delta instead of clearing in beforeEach (§7.320)",
  "loop-without-count": "a loop over getAll*() passes on zero elements — assert how many it iterates first (toHaveLength) (§7.401)",
  "flatten-style": "under jest-expo NativeWind never converts className, so the flattened style is always empty — assert props.className (§7.285)",
  "parent-host": "getByText(x).parent is a composite, not the host View — walk to the host element explicitly (§7.317)",
  "node-tobe": "toBe between two RNTL nodes hangs on failure (it pretty-prints the tree) — compare a label or testID string (§7.373)",
  "gate-helper": "completeMonth() satisfies the completeness gate, so a gate/block test that calls it asserts nothing — build the month by hand (§7.111)",
  "fixture-finally": "a Deno fixture created outside try/finally leaks its tenant into the shared DB when anything throws — wrap everything after creation in try { … } finally { teardown } (§7.174)",
};

export function blank(src, path) {
  let out = src;
  for (const c of commentsOf(src, path, "js")) {
    const [s, e] = c.range;
    out = out.slice(0, s) + out.slice(s, e).replace(/[^\n]/g, " ") + out.slice(e);
  }
  return out;
}

function close(src, open) {
  const pair = { "(": ")", "{": "}", "[": "]" };
  const stack = [];
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c in pair) stack.push(pair[c]);
    else if (c === stack[stack.length - 1]) { stack.pop(); if (!stack.length) return i; }
  }
  return src.length;
}

const lineAt = (src, off) => src.slice(0, off).split("\n").length;

export function scan(raw, path) {
  const src = blank(raw, path);
  const hits = [];
  const hit = (rule, off) => hits.push({ rule, line: lineAt(src, off) });
  const app = path.startsWith("SwimChapterApp/");
  const admin = path.startsWith("SwimChapterAdmin/");
  const deno = path.startsWith("supabase/functions/");

  if (!/tierBoundaries\.drift\.test\.ts$/.test(path) && /\breaddirSync\b/.test(src)) {
    const m = /(?:endsWith\(\s*|===\s*)["'`](?:\/)?page\.tsx["'`]/.exec(src);
    if (m) hit("page-keyed-scan", m.index);
  }

  for (const m of src.matchAll(/\bexpect\(/g)) {
    const end = close(src, m.index + m[0].length - 1);
    if (/\?\./.test(src.slice(m.index, end)) && /^\)\s*\.not\s*\.toBe\(/.test(src.slice(end))) hit("not-tobe-absent", m.index);
  }

  if (admin) for (const m of src.matchAll(/\bbeforeEach\(/g)) {
    const body = src.slice(m.index, close(src, m.index + m[0].length - 1));
    const r = /\.mock(?:Reset|Clear)\(\)/.exec(body);
    if (r) hit("spy-clear-in-beforeeach", m.index + r.index);
  }

  if (app || admin) {
    for (const m of src.matchAll(/\b(?:screen\.)?(?:get|query|find)All\w*\([^;]*?\)\s*\.forEach\(/g)) hit("loop-without-count", m.index);
    for (const m of src.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?(?:screen\.)?(?:get|query|find)All\w*\(/g)) {
      const v = m[1];
      const used = new RegExp(`(?:\\b${v}\\.forEach\\(|\\bof\\s+${v}\\b|\\b${v}\\.every\\()`).exec(src.slice(m.index));
      if (used && !new RegExp(`expect\\(\\s*${v}(?:\\.length)?\\s*\\)\\s*\\.(?:toHaveLength|toBe|toBeGreaterThan|toBeGreaterThanOrEqual)\\(`).test(src)) hit("loop-without-count", m.index + used.index);
    }
  }

  if (app) {
    for (const m of src.matchAll(/\bStyleSheet\.flatten\(/g)) hit("flatten-style", m.index);
    for (const m of src.matchAll(/\b(?:screen\.)?(?:get|query|find)By\w*\([^;]*?\)\s*\.parent\b|\bwithin\(\s*[\w.]+\.parent\b/g)) hit("parent-host", m.index);
    for (const m of src.matchAll(/\bexpect\(\s*(?:screen\.)?(?:get|query)By\w*\(/g)) {
      const after = src.slice(close(src, src.indexOf("(", m.index)));
      if (/^\)\s*\.toBe\(\s*(?:screen\.)?(?:[a-z]\w*\s*\)|(?:get|query)By\w*\()/.test(after) && !/^\)\s*\.toBe\(\s*(?:null|undefined|true|false)\s*\)/.test(after)) hit("node-tobe", m.index);
    }
  }

  if (deno) for (const m of src.matchAll(/\bDeno\.test\(\s*(["'`])([^"'`]*)\1/g)) {
    const open = src.indexOf("{", m.index + m[0].length);
    if (open < 0) continue;
    const body = src.slice(open, close(src, open));
    if (/gate|block|complete/i.test(m[2])) {
      const c = /\.completeMonth\(/.exec(body);
      if (c) hit("gate-helper", open + c.index);
    }
    const f = /\bawait\s+(?:newScenario|create\w*|seed\w*)\(/.exec(body);
    if (f && !/\bfinally\b/.test(body.slice(f.index))) hit("fixture-finally", open + f.index);
  }
  return hits;
}

export function files() {
  const out = execFileSync("git", ["-C", ROOT, "ls-files", "SwimChapterApp", "SwimChapterAdmin", "supabase/functions"], { encoding: "utf8", maxBuffer: 64 << 20 })
    .split("\n")
    .filter((f) => /\.test\.tsx?$/.test(f) && !f.includes("node_modules/") && existsSync(join(ROOT, f)));
  return out.sort();
}

function scanOrDie(f) {
  try {
    return scan(readFileSync(join(ROOT, f), "utf8"), f);
  } catch (e) {
    console.error(`✗ cannot parse ${f}: ${String(e?.message ?? e).split("\n")[0]} — the check cannot vouch for it`);
    process.exit(2);
  }
}

export function counts() {
  const res = new Map();
  for (const f of files()) for (const h of scanOrDie(f)) {
    const k = `${f}\t${h.rule}`;
    if (!res.has(k)) res.set(k, []);
    res.get(k).push(h.line);
  }
  return res;
}

const CANARIES = [
  ["page-keyed-scan", "SwimChapterAdmin/a.test.ts", "readdirSync(d).filter((n) => n.endsWith(\"page.tsx\"));"],
  ["not-tobe-absent", "SwimChapterAdmin/a.test.ts", "expect(m.get(id)?.status).not.toBe(\"void\");"],
  ["spy-clear-in-beforeeach", "SwimChapterAdmin/a.test.ts", "beforeEach(() => {\n  rpc.mockClear();\n});"],
  ["loop-without-count", "SwimChapterAdmin/a.test.tsx", "screen.getAllByRole(\"button\").forEach((b) => expect(b).toBeDisabled());"],
  ["loop-without-count", "SwimChapterApp/a.test.tsx", "const rows = screen.getAllByText(/x/);\nfor (const r of rows) expect(r).toBeTruthy();"],
  ["flatten-style", "SwimChapterApp/a.test.tsx", "expect(StyleSheet.flatten(el.props.style)).toEqual({});"],
  ["parent-host", "SwimChapterApp/a.test.tsx", "const box = getByText(\"x\").parent;"],
  ["node-tobe", "SwimChapterApp/a.test.tsx", "expect(screen.getByText(\"a\")).toBe(first);"],
  ["gate-helper", "supabase/functions/x/test/a.test.ts", "Deno.test(\"the gate blocks an unmarked month\", async () => {\n  const s = await newScenario({});\n  try { await s.completeMonth(\"2026-01\"); } finally { await s.teardown(); }\n});"],
  ["fixture-finally", "supabase/functions/x/test/a.test.ts", "Deno.test(\"x\", async () => {\n  const s = await newScenario({});\n  await s.mark();\n  await s.teardown();\n});"],
];
const CLEAN = [
  ["SwimChapterAdmin/a.test.tsx", "const bs = screen.getAllByRole(\"button\");\nexpect(bs).toHaveLength(3);\nbs.forEach((b) => expect(b).toBeDisabled());\nexpect(m.get(id)).toEqual({ status: \"void\" });\n// rpc.mockClear() in beforeEach(() => {})"],
  ["supabase/functions/x/test/a.test.ts", "Deno.test(\"bills a month\", async () => {\n  const s = await newScenario({});\n  try { await s.completeMonth(\"2026-01\"); } finally { await s.teardown(); }\n});"],
];

export function selfTest() {
  const bad = [];
  for (const [rule, path, src] of CANARIES) if (!scan(src, path).some((h) => h.rule === rule)) bad.push(`canary for ${rule} (${path}) did not fire`);
  for (const [path, src] of CLEAN) for (const h of scan(src, path)) bad.push(`clean sample ${path} fired ${h.rule} at line ${h.line}`);
  return bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const BASE = join(ROOT, "scripts/test-trap-baseline.tsv");
  const argv = process.argv.slice(2);
  const broken = selfTest();
  if (broken.length) { for (const b of broken) console.error(`✗ ${b}`); process.exit(2); }
  if (argv.length && argv[0] !== "--write") {
    let n = 0;
    for (const f of argv) for (const h of scan(readFileSync(f, "utf8"), f)) { n++; console.log(`${f}:${h.line}: ${h.rule} — ${RULES[h.rule]}`); }
    process.exit(n ? 1 : 0);
  }
  const all = files();
  if (all.length < 300) { console.error(`✗ scanned ${all.length} test files (need ≥300) — the check is broken`); process.exit(2); }
  const now = counts();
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
  if (over.length) {
    for (const [k, lines] of over) {
      const [file, rule] = k.split("\t");
      console.log(`✗ ${file}: ${rule} ${base.get(k) ?? 0} → ${lines.length} (lines ${lines.join(", ")})\n    ${RULES[rule]}`);
    }
    process.exit(1);
  }
  const total = [...now.values()].reduce((a, l) => a + l.length, 0);
  const shrunk = [...base].filter(([k, c]) => (now.get(k)?.length ?? 0) < c).length;
  console.log(`✓ test traps: ${all.length} test files, ${total} baselined hit(s), none new${shrunk ? ` — ${shrunk} row(s) fell below the baseline, run --write to lock the gain` : ""}`);
}
