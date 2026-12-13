import { execFileSync } from "node:child_process";
import { ROOT, commentsOf, langOf } from "./comments.mjs";

const [base, head, ...paths] = process.argv.slice(2);
const show = (rev, p) => {
  try { return execFileSync("git", ["-C", ROOT, "show", `${rev}:${p}`], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] }); }
  catch { return ""; }
};
const count = (rev) => {
  const c = {};
  for (const p of paths) {
    const lang = langOf(p) ?? (p.endsWith(".sql") ? "sql" : p.endsWith(".sh") ? "sh" : /\.(tsx?|jsx?|mjs|cjs)$/.test(p) ? "js" : null);
    if (!lang) continue;
    for (const k of commentsOf(show(rev, p), p, lang)) if (k.marker) c[k.marker] = (c[k.marker] ?? 0) + 1;
  }
  return c;
};
const a = count(base), b = count(head);
const diff = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => (a[k] ?? 0) !== (b[k] ?? 0));
for (const k of diff) console.log(`✗ marker ${k}: ${a[k] ?? 0} at ${base}, ${b[k] ?? 0} at ${head} — a comments(…) commit keeps every marker`);
if (!diff.length) console.log(`✓ markers unchanged across ${paths.length} file(s)`);
process.exit(diff.length ? 1 : 0);
