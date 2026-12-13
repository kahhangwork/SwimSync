import { readFileSync } from "node:fs";
import { lineDiff } from "../../../scripts/lib/sql-strip.mjs";
import { sqlNormalised } from "../../../scripts/lib/comments.mjs";

const [beforeF, afterF, stampFile] = process.argv.slice(2);
const before = JSON.parse(readFileSync(beforeF, "utf8")), after = JSON.parse(readFileSync(afterF, "utf8"));
const key = (f) => `${f.proname}(${f.identity})`;
const A = new Map(after.map((f) => [key(f), f]));
let fail = 0;
if (before.length !== after.length) { console.log(`✗ count ${before.length} → ${after.length}`); fail++; }
for (const b of before) {
  const a = A.get(key(b));
  if (!a) { console.log(`✗ ${key(b)} missing`); fail++; continue; }
  for (const k of Object.keys(b)) {
    if (["prosrc", "functiondef", "md5"].includes(k)) continue;
    if (JSON.stringify(b[k]) !== JSON.stringify(a[k])) { console.log(`✗ ${key(b)}.${k}: ${JSON.stringify(b[k])} → ${JSON.stringify(a[k])}`); fail++; }
  }
  if (sqlNormalised(b.prosrc) !== sqlNormalised(a.prosrc)) { console.log(`✗ ${key(b)}: prosrc tokens differ`); fail++; }
  const had = new Set(b.prosrc.split("\n"));
  const unmarked = a.prosrc.split("\n").map((l) => (had.has(l) ? l : l.replace(/ -- clock(: stamp|-real: .*)$/, ""))).join("\n");
  const { problems, review } = lineDiff(b.prosrc, unmarked);
  for (const p of problems) { console.log(`✗ ${key(b)}: ${p}`); fail++; }
  for (const r of review) console.log(`? ${key(b)}: ${r}`);
  if (b.prosrc === a.prosrc) console.log(`· ${key(b)}: prosrc unchanged`);
}
if (stampFile) {
  const want = readFileSync(stampFile, "utf8").split("\n").filter(Boolean).length;
  const got = after.reduce((n, f) => n + (f.prosrc.match(/ -- clock(: stamp|-real: .*)$/gm) ?? []).length, 0);
  if (got < want) { console.log(`✗ ${got} clock marker(s), stamp file has ${want} entries`); fail++; }
  else console.log(`✓ ${got} clock marker(s) for ${want} stamp entr(ies)`);
}
console.log(fail ? `✗ ${fail} difference(s)` : `✓ ${before.length} function(s): every attribute equal but prosrc; prosrc token-equal; line diff = -- deletions only`);
process.exit(fail ? 1 : 0);
