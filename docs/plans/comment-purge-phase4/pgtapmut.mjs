import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const [listPath, only] = process.argv.slice(2);
if (!listPath) { console.error("usage: pgtapmut.mjs <mutations.mjs> [<id,id,…>]"); process.exit(2); }
const { MUTATIONS } = await import(pathToFileURL(resolve(listPath)).href);
const picked = only ? new Set(only.split(",")) : null;

const q = (s) => `$mut$${s}$mut$`;
const editSql = (m) => {
  if (m.sql) return m.sql;
  const sig = m.fn.includes("(") ? `${q(m.fn)}::regprocedure` : `${q(m.fn)}::regproc`;
  const steps = (m.edits ?? [[m.from, m.to]]).map(([from, to]) => `
    n := (length(d) - length(replace(d, ${q(from)}, ''))) / length(${q(from)});
    IF n ${m.all ? "< 1" : "<> 1"} THEN RAISE EXCEPTION 'NOAPPLY: % matches', n; END IF;
    d := replace(d, ${q(from)}, ${q(to)});`).join("");
  return `DO $do$ DECLARE d text := pg_get_functiondef(${sig}); n int; BEGIN${steps}
    EXECUTE d; END $do$;`;
};
const run = (test, pre) => {
  const body = readFileSync(join(ROOT, "supabase/tests", test), "utf8");
  const input = `\\set ON_ERROR_STOP off\nBEGIN;\nCREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;\nSET search_path TO public, extensions;\n${pre}\n\\echo MUTATED\n${body}\nROLLBACK;\n`;
  const r = spawnSync("docker", ["exec", "-i", "supabase_db_SwimSync", "psql", "-U", "postgres", "-d", "postgres", "-XqAt"],
    { input, encoding: "utf8", timeout: 120_000, maxBuffer: 64 << 20 });
  return { out: r.stdout, err: r.stderr };
};
const verdictOf = (out, name) => {
  const hits = out.split("\n").filter((l) => /^(not )?ok \d+/.test(l) && l.includes(name));
  if (hits.length !== 1) return { state: hits.length ? `AMBIGUOUS(${hits.length})` : "ABSENT" };
  return { state: hits[0].startsWith("not ok") ? "RED" : "GREEN", line: hits[0] };
};

const base = new Map();
let bad = 0;
for (const m of MUTATIONS) {
  if (picked && !picked.has(String(m.id))) continue;
  if (!base.has(m.test)) base.set(m.test, run(m.test, "").out);
  const say = (v, note = "") => { if (v !== "RED") bad++; console.log(`${v.padEnd(13)} ${String(m.id).padEnd(5)} ${m.why} → "${m.name}"${note}`); };
  const b = verdictOf(base.get(m.test), m.name);
  if (b.state !== "GREEN") { say(`BASE-${b.state}`); continue; }
  const { out, err } = run(m.test, editSql(m));
  const firstErr = /ERROR: .*/.exec(err)?.[0] ?? "";
  if (/ERROR/.test(err.split("MUTATED")[0]) && !/^(not )?ok/m.test(out)) { say("NOAPPLY", ` ${firstErr}`); continue; }
  const v = verdictOf(out, m.name);
  if (v.state === "RED") say("RED");
  else if (v.state === "GREEN") say("GREEN!!");
  else say("BROKE", ` ${firstErr}`);
}
process.exit(bad ? 1 : 0);
