import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, sqlCommentRanges } from "./comments.mjs";

export const RULES = {
  "set-local": "SET LOCAL outside a transaction is a no-op and the probe runs as postgres — open the file with BEGIN (§7.16)",
  "throws-null": "a throws_ok with a NULL message passes on ANY raise, a permission error included — pin the refusal message, or pick a subject only the guard under test can refuse (§7.112, §7.147)",
  "temp-grant": "a temp table read under SET LOCAL ROLE needs GRANT SELECT ON it TO that role, or the probe dies on 42501 and a message-blind throws_ok calls it a PASS (§7.147)",
  "unscoped-count": "an unscoped count(*) counts a sibling fixture's rows too — scope it to this file's own ids (§7.272)",
  "deferred-role": "a test that makes a profile tenant_admin must end with SET CONSTRAINTS ALL IMMEDIATE before finish(), or the commit-time role check never fires inside the rolled-back test (§7.294)",
  "tautology": "the subject of this assertion is a literal, so it cannot fail — assert on a call, a column or a query (§7.338)",
  "stamp-advance": "NOW() is the transaction's timestamp, so a stamp can never be seen to advance inside the test — plant the old value under ALTER TABLE … DISABLE TRIGGER (§7.220)",
  "throws-state": "throws_ok rolls back its own subtransaction, so 'state unchanged' right after it is true by construction — prove atomicity with a mutation that swallows the inner exception (§7.403)",
  "bulk-analyze": "1,000 or more rows go in and the planner still thinks the table is empty, so a later query can stall CI for hours — ANALYZE the table after the insert and before the first query (DEPLOYMENT #168, #169)",
};

const ASSERT = /\b(is|isnt|ok|cmp_ok|results_eq|set_eq|bag_eq|matches|alike|throws_ok|lives_ok)\s*\(/g;
const SCALAR = new Set(["is", "isnt", "ok", "cmp_ok", "matches", "alike"]);

export function blankComments(src) {
  let out = src;
  for (const c of sqlCommentRanges(src)) {
    const [s, e] = c.range;
    out = out.slice(0, s) + out.slice(s, e).replace(/[^\n]/g, " ") + out.slice(e);
  }
  return out;
}

export function maskStrings(src) {
  let out = "", i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "$") {
      const m = /^\$([A-Za-z_]\w*)?\$/.exec(src.slice(i));
      if (m) {
        const end = src.indexOf(m[0], i + m[0].length);
        if (end > 0) {
          const body = src.slice(i, end + m[0].length);
          out += "'" + body.slice(1, -1).replace(/[^\n]/g, "_") + "'";
          i = end + m[0].length;
          continue;
        }
      }
    }
    if (ch === "'") {
      let j = i + 1;
      const esc = /[eE]/.test(src[i - 1] ?? "") && !/\w/.test(src[i - 2] ?? "");
      while (j < src.length) {
        if (esc && src[j] === "\\") { j += 2; continue; }
        if (src[j] === "'") { if (src[j + 1] === "'") { j += 2; continue; } break; }
        j++;
      }
      out += "'" + src.slice(i + 1, j).replace(/[^\n]/g, "_") + "'";
      i = j + 1;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

export function args(src, open) {
  const res = [];
  let depth = 0, start = open, i = open;
  for (; i < src.length; i++) {
    const ch = src[i];
    if (ch === "(") depth++;
    else if (ch === ")") { if (depth === 0) break; depth--; }
    else if (ch === "," && depth === 0) { res.push([start, i]); start = i + 1; }
  }
  res.push([start, i]);
  return { spans: res, end: i };
}

const lineAt = (src, off) => src.slice(0, off).split("\n").length;

function statements(masked) {
  const out = [];
  let start = 0;
  for (let i = 0; i < masked.length; i++) if (masked[i] === ";") { out.push([start, i]); start = i + 1; }
  if (masked.slice(start).trim()) out.push([start, masked.length]);
  return out;
}

const bulkSeries = (st) => [...st.matchAll(/\bgenerate_series\s*\(\s*(-?\d+)\s*,\s*(-?\d+)\s*(?:,\s*(-?\d+)\s*)?\)/gi)]
  .some(([, from, to, step = 1]) => Math.floor((to - from) / step) + 1 >= 1000);

const bareTable = (name) => name.trim().toLowerCase().replace(/"/g, "").replace(/^public\./, "").split(/[\s(]/)[0];

function analyzed(st) {
  const a = /^\s*ANALY[SZ]E\b\s*(?:\([^)]*\)\s*|VERBOSE\b\s*)?([\s\S]*)$/i.exec(st);
  return a && a[1].replace(/\([^)]*\)/g, "").split(",").map(bareTable).filter(Boolean);
}

const BUILTIN = /^(in|any|all|and|or|not|exists|values|as|on|over|filter|coalesce|count|sum|min|max|lower|upper|now|generate_series|jsonb?_\w+|to_jsonb?|array_\w+|string_agg|row_number|app_now|app_today|set_config|current_setting)$/i;

const calls = (st, name) => [...st.matchAll(new RegExp(`(?<![\\w.])(?:public\\.)?(${name})\\s*\\(`, "gi"))]
  .some(([call, fn]) => !BUILTIN.test(fn) && call.search(ASSERT) < 0);

function reads(st, tables) {
  const touches = calls(st, "\\w+") || tables.some((t) => new RegExp(`\\b${t}\\b`, "i").test(st));
  if (st.search(ASSERT) >= 0) return touches;
  if (/^\s*(SELECT|WITH)\b/i.test(st)) {
    return touches && !/\bINSERT\s+INTO\b/i.test(st) && !/^\s*SELECT\s+(pg_temp\.\w+|set_config|plan|no_plan)\s*\(/i.test(st);
  }
  if (!/^\s*CREATE\s+(TEMP(ORARY)?\s+)?TABLE\b[\s\S]*?\bAS\b/i.test(st)) return false;
  return calls(st, "\\w+_\\w+");
}

function helperTables(code) {
  const helpers = new Map();
  for (const [, name, , body] of code.matchAll(/\bFUNCTION\s+pg_temp\.(\w+)\s*\([^;]*?\bAS\s+(\$\w*\$)([\s\S]*?)\2/gi)) {
    const tables = [...body.matchAll(/\bINSERT\s+INTO\s+([\w."]+)/gi)].map((x) => bareTable(x[1]));
    helpers.set(name.toLowerCase(), tables.map((t) => (t === "auth.users" ? "profiles" : t)));
  }
  return helpers;
}

function unanalyzedBulk(m, code) {
  const helpers = helperTables(code);
  const pending = [];
  const sources = [];
  for (const [s, e] of statements(m)) {
    const st = m.slice(s, e);
    const tables = analyzed(st);
    if (tables) {
      for (const p of pending) {
        if (p.late) continue;
        p.tables = tables.length ? p.tables.filter((t) => !tables.includes(t)) : [];
        p.done = !p.tables.length;
      }
      continue;
    }
    const quoted = [...code.slice(s, e).matchAll(/(?:\$(\w*)\$|')(\s*(?:SELECT|WITH)\b[\s\S]*?)(?:\$\1\$|')/gi)].map((x) => x[2]);
    for (const p of pending) if (!p.done && reads([st, ...quoted].join(" "), p.tables)) p.late = true;
    const at = s + st.search(/\S/);
    const into = /\bINSERT\s+INTO\s+([\w."]+)/i.exec(st);
    const fromSource = into && !/\bWHERE\b[\s\S]*(?<![<>!])=\s*\d|\bVALUES\b/i.test(st) &&
      sources.some((v) => new RegExp(`\\b(?:FROM|JOIN)\\s+${v}\\b`, "i").test(st));
    if (!bulkSeries(st) && !fromSource) continue;
    const view = /\bCREATE\s+(?:TEMP(?:ORARY)?\s+)?(?:VIEW|TABLE)\s+(\w+)/i.exec(st);
    if (view) sources.push(view[1]);
    if (into) pending.push({ tables: [bareTable(into[1])], at: s + into.index });
    const helper = helpers.get(/^\s*SELECT\s+pg_temp\.(\w+)\s*\(/i.exec(st)?.[1].toLowerCase());
    if (helper?.length) {
      const people = ["parent", "coach"].filter((kind) => helper.includes("profiles") && code.slice(s, e).includes(`'${kind}'`));
      pending.push({ tables: [...helper, ...people.map((kind) => (kind === "coach" ? "coaches" : "parents"))], at });
    }
  }
  return pending.filter((p) => !p.done).map((p) => p.at);
}

export function scan(src) {
  const code = blankComments(src);
  const m = maskStrings(code);
  const hits = [];
  const hit = (rule, off) => hits.push({ rule, line: lineAt(src, off) });

  const firstSetLocal = /\bSET\s+LOCAL\s+(ROLE\b|"?request\.jwt)/i.exec(m);
  if (firstSetLocal && !/\b(BEGIN|START\s+TRANSACTION)\s*;/i.test(m.slice(0, firstSetLocal.index))) hit("set-local", firstSetLocal.index);

  const temps = new Set([...m.matchAll(/\bCREATE\s+TEMP(?:ORARY)?\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)/gi)].map((x) => x[1].toLowerCase()));
  const ownedTemps = new Set();
  const granted = new Set([...m.matchAll(/\bGRANT\b[^;]*?\bON\s+(?:TABLE\s+)?([^;]*?)\bTO\b/gi)]
    .flatMap((x) => x[1].split(",").map((t) => t.trim().toLowerCase())));

  let role = null;
  for (const [s, e] of statements(m)) {
    const st = m.slice(s, e);
    const r = /\bSET\s+LOCAL\s+ROLE\s+(\w+)/i.exec(st) ?? /\bSET\s+ROLE\s+(\w+)/i.exec(st);
    if (r) role = /^(postgres|service_role|none)$/i.test(r[1]) ? null : r[1].toLowerCase();
    else if (/\bRESET\s+ROLE\b/i.test(st) || /\bROLLBACK\b/i.test(st)) role = null;
    const made = /\bCREATE\s+TEMP(?:ORARY)?\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([A-Za-z_]\w*)/i.exec(st);
    if (made && !role) ownedTemps.add(made[1].toLowerCase());
    if (role) {
      for (const t of ownedTemps) {
        if (granted.has(t)) continue;
        const re = new RegExp(`\\b${t}\\b`, "i");
        const raw = code.slice(s, e);
        if (re.test(raw) && !/\bCREATE\s+TEMP/i.test(st)) { hit("temp-grant", s + raw.search(re)); break; }
      }
    }
  }

  let lastFlip = -1;
  for (const st of statements(m)) {
    const upd = /\bUPDATE\s+(?:public\.)?profiles\b/i.exec(m.slice(st[0], st[1]));
    if (upd && /tenant_admin/.test(code.slice(st[0], st[1]))) lastFlip = st[0] + upd.index;
  }
  if (lastFlip >= 0 && !/\bSET\s+CONSTRAINTS\s+ALL\s+IMMEDIATE\s*;/i.test(m.slice(lastFlip))) hit("deferred-role", lastFlip);

  for (const c of m.matchAll(/\bcount\s*\(\s*\*\s*\)\s+FROM\s+([A-Za-z_][\w.]*)/gi)) {
    const table = c[1].toLowerCase().replace(/^public\./, "");
    if (/^\s*\(/.test(m.slice(c.index + c[0].length))) continue;
    if (temps.has(table) || table.startsWith("_") || table.startsWith("pg_") || table.includes("information_schema")) continue;
    let depth = 0, j = c.index + c[0].length, tail = "";
    for (; j < m.length; j++) {
      const ch = m[j];
      if (ch === "(") depth++;
      else if (ch === ")") { if (depth === 0) break; depth--; }
      else if (ch === ";") break;
      tail += ch;
    }
    if (!/\b(WHERE|JOIN)\b/i.test(tail)) hit("unscoped-count", c.index);
  }

  for (const at of unanalyzedBulk(m, code)) hit("bulk-analyze", at);

  let lastThrows = -1;
  for (const a of m.matchAll(ASSERT)) {
    const fn = a[1].toLowerCase();
    const open = a.index + a[0].length;
    if (/[\w.]/.test(m[a.index - 1] ?? "")) continue;
    const { spans } = args(m, open);
    const argText = (k) => (spans[k] ? m.slice(spans[k][0], spans[k][1]).trim() : undefined);
    const rawArg = (k) => (spans[k] ? code.slice(spans[k][0], spans[k][1]).trim() : undefined);
    if (fn === "throws_ok") {
      if (/^NULL$/i.test(argText(spans.length >= 3 ? 2 : 1) ?? "")) hit("throws-null", a.index);
      lastThrows = a.index;
      continue;
    }
    if (fn === "lives_ok") { lastThrows = -1; continue; }
    const subj = argText(0) ?? "";
    const bare = subj.replace(/'[^']*'/g, "").replace(/::\s*[A-Za-z_][\w ]*(\[\])?/g, "");
    if (SCALAR.has(fn) && subj && !/[A-Za-z_(]/.test(bare)) hit("tautology", a.index);
    const desc = (rawArg(spans.length - 1) ?? "").toLowerCase();
    if (lastThrows >= 0 && /\b(unchanged|still|untouched|intact|not (?:changed|written|created|inserted|updated)|nothing (?:was )?(?:written|changed|created))\b/.test(desc)) hit("throws-state", a.index);
    lastThrows = -1;
    const cmp = code.slice(a.index, spans[spans.length - 1][1]);
    if (/_at\b[^,]*?(>|>=|'>')|'>'[^,]*_at\b/.test(cmp) && /\b(now|app_now)\s*\(|_at\b/i.test(cmp) && !/\bDISABLE\s+TRIGGER\b/i.test(m)) hit("stamp-advance", a.index);
  }
  return hits;
}

export function files() {
  const out = [];
  const walk = (dir, pred) => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== "node_modules") walk(p, pred); }
      else if (pred(e.name)) out.push(p);
    }
  };
  walk(join(ROOT, "supabase/tests"), (n) => n.endsWith(".sql"));
  walk(join(ROOT, "scripts"), (n) => n.endsWith(".sql"));
  walk(join(ROOT, ".claude/skills/run-ui-playwright/drivers"), (n) => n.endsWith(".sql"));
  return out.sort();
}

export function counts() {
  const res = new Map();
  for (const f of files()) {
    const rel = relative(ROOT, f);
    const pg = rel.startsWith("supabase/tests/") && rel.endsWith(".test.sql");
    for (const h of scan(readFileSync(f, "utf8"))) {
      if (!pg && h.rule !== "set-local") continue;
      const k = `${rel}\t${h.rule}`;
      if (!res.has(k)) res.set(k, []);
      res.get(k).push(h.line);
    }
  }
  return res;
}

const CANARIES = [
  ["set-local", "SET LOCAL ROLE authenticated;\nSELECT 1;"],
  ["throws-null", "BEGIN;\nSELECT throws_ok($$ SELECT f() $$, 'P0001', NULL, 'd');"],
  ["temp-grant", "BEGIN;\nCREATE TEMP TABLE _t AS SELECT 1 AS id;\nSET LOCAL ROLE authenticated;\nSELECT throws_ok($$ SELECT g((SELECT id FROM _t)) $$, 'x');"],
  ["unscoped-count", "BEGIN;\nSELECT is((SELECT count(*) FROM invoices)::int, 2, 'd');"],
  ["deferred-role", "BEGIN;\nUPDATE profiles SET role = 'tenant_admin' WHERE id = 'x';\nSELECT * FROM finish();"],
  ["tautology", "BEGIN;\nSELECT is('2026-08-01'::date, '2026-08-01'::date, 'd');"],
  ["stamp-advance", "BEGIN;\nSELECT ok((SELECT graded_at > app_now() - interval '1 day' FROM t), 'd');"],
  ["throws-state", "BEGIN;\nSELECT throws_ok($$ SELECT f() $$, 'P0001', 'm', 'd');\nSELECT is((SELECT s FROM t), 'a', 'and the row is unchanged');"],
  ["bulk-analyze", "BEGIN;\nANALYZE students;\nINSERT INTO students (id)\nSELECT n FROM generate_series(2001,1001,-1) n;\nANALYZE parents;\nSELECT f();"],
  ["bulk-analyze", "BEGIN;\nCREATE TEMP VIEW seed AS SELECT n FROM generate_series(1,1003) n;\nINSERT INTO credit_notes (id) SELECT n FROM seed;\nSELECT f();"],
  ["bulk-analyze", "BEGIN;\nCREATE FUNCTION pg_temp.make_user(n integer) RETURNS void LANGUAGE sql AS $$ INSERT INTO auth.users (id) VALUES (n) $$;\nSELECT pg_temp.make_user(n) FROM generate_series(1, 1000) n;\nANALYZE classes;\nSELECT f();"],
  ["bulk-analyze", "BEGIN;\nINSERT INTO students SELECT n FROM generate_series(1,1000) n;\nSELECT slow_query();\nANALYZE students;"],
  ["bulk-analyze", "BEGIN;\nINSERT INTO students SELECT n FROM generate_series(1,1000) n;\nCREATE TEMP TABLE pages AS SELECT student_table(1);\nANALYZE students;"],
  ["bulk-analyze", "BEGIN;\nINSERT INTO students SELECT n FROM generate_series(1,1000) n;\nSELECT results_eq($$SELECT student_table()$$, $$SELECT 1$$);\nANALYZE students;"],
  ["bulk-analyze", "BEGIN;\nCREATE TEMP TABLE families AS SELECT n FROM generate_series(1,1000) n;\nINSERT INTO parent_tenants SELECT n FROM families WHERE n >= 1;\nANALYZE parents;\nSELECT f();"],
];
const CLEAN = [
  "BEGIN;\nCREATE FUNCTION pg_temp.make_user(n integer) RETURNS void LANGUAGE sql AS $$ INSERT INTO auth.users (id) VALUES (n) $$;\nINSERT INTO public.students (id) SELECT n FROM generate_series(1,1000) n;\nSELECT pg_temp.make_user(n) FROM generate_series(1,1000) n;\nCREATE TEMP TABLE kids AS SELECT n FROM generate_series(1,1000) n JOIN students s ON s.id = pg_temp.sid(n);\nINSERT INTO parent_students SELECT n FROM kids WHERE n=13;\nSELECT 1;\nANALYZE profiles;\nANALYZE students;\nSELECT is(g(), ARRAY(SELECT n FROM generate_series(1,2000) n), 'd');",
  "BEGIN;\nINSERT INTO students (id) SELECT n FROM generate_series(1,999) n;\nINSERT INTO students (id) SELECT n FROM generate_series(0,2000,10) n;\nINSERT INTO students (id) SELECT n FROM generate_series(1000,1) n;\nSELECT f();",
  "BEGIN;\nCREATE TEMP TABLE _t AS SELECT 1 AS id;\nGRANT SELECT ON _t TO authenticated;\nSET LOCAL ROLE authenticated;\nSELECT throws_like($$ SELECT g((SELECT id FROM _t)) $$, '%refused', 'd');\nSELECT is((SELECT count(*) FROM invoices WHERE tenant_id = 'x')::int, 2, 'd');\nSELECT is(f('2026-08-01'), '2026-08-01'::date, 'd');\n-- SELECT throws_ok($$ x $$, 'P0001', NULL, 'commented out');\nSELECT * FROM finish();",
];

export function selfTest() {
  const bad = [];
  for (const [rule, src] of CANARIES) if (!scan(src).some((h) => h.rule === rule)) bad.push(`canary for ${rule} did not fire`);
  for (const src of CLEAN) for (const h of scan(src)) bad.push(`clean sample fired ${h.rule} at line ${h.line}`);
  return bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { writeFileSync } = await import("node:fs");
  const BASE = join(ROOT, "scripts/pgtap-trap-baseline.tsv");
  const argv = process.argv.slice(2);
  const broken = selfTest();
  if (broken.length) { for (const b of broken) console.error(`✗ ${b}`); process.exit(2); }
  if (argv.length && argv[0] !== "--write") {
    let n = 0;
    for (const f of argv) for (const h of scan(readFileSync(f, "utf8"))) { n++; console.log(`${f}:${h.line}: ${h.rule} — ${RULES[h.rule]}`); }
    process.exit(n ? 1 : 0);
  }
  const now = counts();
  const scanned = files().filter((f) => f.endsWith(".test.sql")).length;
  if (scanned < 80) { console.error(`✗ scanned ${scanned} pgTAP files (need ≥80) — the check is broken`); process.exit(2); }
  const base = new Map();
  if (existsSync(BASE)) for (const l of readFileSync(BASE, "utf8").split("\n").filter(Boolean)) {
    const [file, rule, c] = l.split("\t");
    base.set(`${file}\t${rule}`, Number(c));
  }
  const over = [];
  for (const [k, lines] of now) if (lines.length > (base.get(k) ?? 0)) over.push([k, lines, base.get(k) ?? 0]);
  if (argv[0] === "--write") {
    if (over.length && existsSync(BASE)) { for (const [k, l, b] of over) console.error(`✗ refusing to raise ${k.replace("\t", " ")}: ${b} → ${l.length}`); process.exit(1); }
    const rows = [...now].map(([k, l]) => `${k}\t${l.length}`).sort();
    writeFileSync(BASE, rows.join("\n") + (rows.length ? "\n" : ""));
    console.log(`✓ baseline rewritten: ${rows.length} rows`);
    process.exit(0);
  }
  if (over.length) {
    for (const [k, lines, b] of over) {
      const [file, rule] = k.split("\t");
      console.log(`✗ ${file}: ${rule} ${b} → ${lines.length} (lines ${lines.join(", ")})\n    ${RULES[rule]}`);
    }
    process.exit(1);
  }
  const shrunk = [...base].filter(([k, c]) => (now.get(k)?.length ?? 0) < c).length;
  const total = [...now.values()].reduce((a, l) => a + l.length, 0);
  console.log(`✓ pgTAP traps: ${scanned} files, ${total} baselined hit(s), none new${shrunk ? ` — ${shrunk} row(s) fell below the baseline, run --write to lock the gain` : ""}`);
}
