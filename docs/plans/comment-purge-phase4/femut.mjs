import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const [listPath, only] = process.argv.slice(2);
if (!listPath) { console.error("usage: femut.mjs <mutations.mjs> [<id,id,…>]"); process.exit(2); }
const { MUTATIONS } = await import(pathToFileURL(resolve(listPath)).href);
const picked = only ? new Set(only.split(",")) : null;

const status = execFileSync("supabase", ["status", "-o", "env"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const val = (k) => new RegExp(`^${k}="?([^"\\n]+)"?`, "m").exec(status)?.[1];
const env = { ...process.env, TZ: "UTC", NO_COLOR: "1", SUPABASE_URL: val("API_URL"), SERVICE_ROLE_KEY: val("SERVICE_ROLE_KEY") };
if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(env.SUPABASE_URL ?? "")) { console.error("✗ not a local stack"); process.exit(2); }

const work = mkdtempSync(join(tmpdir(), "femut-"));
const fns = join(work, "functions");
cpSync(join(ROOT, "supabase/functions"), fns, { recursive: true, filter: (p) => !/\/\.env|node_modules/.test(p) });
process.on("exit", () => rmSync(work, { recursive: true, force: true }));

const run = (m) => {
  const args = m.check
    ? ["check", m.check]
    : ["test", "--no-check", "--allow-net", "--allow-env", "--allow-read=..", "--filter", m.filter, m.test];
  const r = spawnSync("deno", args, { cwd: m.check ? fns : join(fns, "generate-invoices"), env, encoding: "utf8", timeout: 240_000 });
  const out = r.stdout + r.stderr;
  return { rc: r.status, out, tally: /(ok|FAILED) \| .*/.exec(out)?.[0] ?? "", passed: Number(/(\d+) passed/.exec(out)?.[1] ?? 0) };
};
const base = new Map();
let bad = 0;
for (const m of MUTATIONS) {
  if (picked && !picked.has(m.id)) continue;
  const label = `${m.id}`.padEnd(8);
  const key = m.check ? `check ${m.check}` : `${m.test} ${m.filter}`;
  if (!base.has(key)) base.set(key, run(m));
  const b = base.get(key);
  const say = (verdict, note = "") => { if (verdict !== "RED") bad++; console.log(`${verdict.padEnd(12)} ${label} ${m.why} ${note}`); };
  if (b.rc !== 0) { say("BASELINE-RED", b.out.slice(-400)); continue; }
  if (!m.check && !b.passed) { say("NOTEST", m.filter); continue; }
  const path = join(fns, m.file);
  const src = readFileSync(path, "utf8");
  const edits = m.edits ?? [[m.from, m.to]];
  const miss = edits.map(([from]) => src.split(from).length - 1).find((n) => n !== 1);
  if (miss !== undefined) { say("NOAPPLY", `(${miss} matches in ${m.file})`); continue; }
  writeFileSync(path, edits.reduce((s, [from, to]) => s.replace(from, () => to), src));
  const r = run(m);
  writeFileSync(path, src);
  if (r.rc === 0) { say("GREEN!!"); continue; }
  if (!m.check && /SyntaxError|Module not found|is not defined|The module's source code could not be parsed/.test(r.out)) { say("BROKE", r.out.slice(-300)); continue; }
  if (!m.check && !/\d+ failed/.test(r.out)) { say("BROKE", r.out.slice(-300)); continue; }
  const first = m.check ? /(TS\d+)/.exec(r.out)?.[0] : /error: (.*)/.exec(r.out)?.[1];
  say("RED", `— ${r.tally} :: ${(first ?? "").slice(0, 140)}`);
}
process.exit(bad ? 1 : 0);
