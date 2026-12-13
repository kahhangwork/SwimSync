import { readFileSync, writeFileSync } from "node:fs";
import { strip, lineDiff, selfTest } from "../../../scripts/lib/sql-strip.mjs";
import { sqlNormalised } from "../../../scripts/lib/comments.mjs";

const [snapFile, upFile, downFile, stampFile] = process.argv.slice(2);
const CLOCK = /(^|[^a-z0-9_])(now\s*\(\s*\)|current_date|current_timestamp|current_time|localtimestamp|clock_timestamp|statement_timestamp|transaction_timestamp)([^a-z0-9_]|$)|'now'|'today'/i;
const stamps = stampFile ? readFileSync(stampFile, "utf8").split("\n").filter(Boolean).map((l) => l.split("|")) : [];
const used = new Set();
const mark = (name, text) => text.split("\n").map((line) => {
  if (!CLOCK.test(line)) return line;
  if (/--/.test(line)) { console.log(`! ${name}: raw clock beside -- (string or comment?), left for a human: ${line.trim()}`); return line; }
  const hit = stamps.find(([fn, pat, marker]) => fn === name && (marker ? new RegExp(pat, "i") : new RegExp(`\\b${pat}\\s*=\\s*now\\s*\\(\\s*\\)`, "i")).test(line));
  if (!hit) { console.log(`! ${name}: raw clock left UNMARKED: ${line.trim()}`); return line; }
  used.add(hit.join("|"));
  return `${line} -- ${hit[2] ?? "clock: stamp"}`;
}).join("\n");
const bad = selfTest();
if (bad.length) { console.error(bad.join("\n")); process.exit(2); }
const snap = JSON.parse(readFileSync(snapFile, "utf8"));
const up = [], down = [];
let fail = 0;
for (const f of snap) {
  const old = f.functiondef.replace(/\s+$/, "");
  const neu = strip(old);
  if (sqlNormalised(old) !== sqlNormalised(neu)) { console.error(`✗ ${f.proname}: token stream changed`); fail++; }
  const { problems, review } = lineDiff(old, neu);
  for (const p of problems) { console.error(`✗ ${f.proname}: ${p}`); fail++; }
  for (const r of review) console.log(`? ${f.proname}: ${r}`);
  up.push(mark(f.proname, neu) + ";\n");
  down.push(old + ";\n");
  console.log(`${f.proname}: ${old.split("\n").length} → ${neu.split("\n").length} lines`);
}
for (const s of stamps) if (!used.has(s.join("|"))) { console.error(`✗ stamp entry matched nothing: ${s.join("|")}`); fail++; }
writeFileSync(upFile, up.join("\n"));
writeFileSync(downFile, down.join("\n"));
process.exit(fail ? 1 : 0);
