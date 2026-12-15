import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { ROOT, commentsOf, langOf } from "./comments.mjs";

export const FENCE_RE = /\b(do not|don.t|never|must not|deliberately|on purpose|intentional|keep in sync|twin|load-bearing)\b/i;
const CITE_RE = /(?<!PRD )§7\.(\d+)(?!\d)/g;
export const CLOSED_GOTCHA = new Set(["already-enforced", "fixed-and-obsolete", "feature-map"]);
export const RULINGS_PATH = "docs/plans/FENCE_RULINGS.tsv";
export const RULING_VERDICTS = new Set(["restates", "mapped", "enforced"]);
export const LOUD_RE = /⚠|\b(MUST|NEVER|DO NOT|LOAD-BEARING|PROHIBITION|DELIBERATELY)\b/;

const KCLASS = [
  ["billing-guard", /\b(invoice|billing|bill|seal|credit note|package|settle|refund|underbill|overbill|unmarked)/i],
  ["sg-date", /(\bUTC\b|\bSGT\b|toISOString|getHours|getDay|timezone|app_now|app_today|\+08|midnight|todayInSg|toSgDate|Asia\/Singapore)/i],
  ["grants-rls", /\b(grant|RLS|policy|policies|privilege|security definer|search_path|service.role|anon)\b/i],
  ["driver-wait", /\b(sleep|waitFor|timeout|force|overlay|flak\w*|settles|untilText|pollUntil)\b/i],
  ["rn-web", /(Alert\.alert|RN-web|react-native-web|useFocusEffect|stays mounted|router\.)/i],
  ["twin-sync", /(TWIN|keep in sync|mirrors?\b|must match|same (rule|logic|shape) as|kept in step)/],
  ["test-proof", /\b(vacuous\w*|false.green|green for|red without|proven red|revert)\b/i],
  ["tenant-scope", /\b(tenant_id|tenant|cross-tenant)\b/i],
  ["null-empty", /\b(null|undefined|empty|missing)\b/i],
  ["ordering", /\b(before|after|order|first|last)\b/i],
];

export function kclassOf(text) {
  return KCLASS.find(([, re]) => re.test(text))?.[0] ?? "other";
}

let gotchas;
export function closedGotchas() {
  if (gotchas) return gotchas;
  const { rows } = JSON.parse(readFileSync(join(ROOT, "docs/plans/GOTCHA_TRIAGE.json"), "utf8"));
  gotchas = new Set(rows.filter((r) => CLOSED_GOTCHA.has(r.status)).map((r) => Number(r.section)));
  return gotchas;
}

let rulings;
export function loadRulings(text) {
  if (text === undefined && rulings) return rulings;
  const src = text ?? (existsSync(join(ROOT, RULINGS_PATH)) ? readFileSync(join(ROOT, RULINGS_PATH), "utf8") : "");
  const map = new Map();
  for (const line of src.split("\n")) {
    if (!line.trim() || line.startsWith("key\t")) continue;
    const [key, verdict] = line.split("\t");
    if (!key || !RULING_VERDICTS.has(verdict)) throw new Error(`${RULINGS_PATH}: bad row: ${line}`);
    map.set(key, verdict);
  }
  if (text === undefined) rulings = map;
  return map;
}

export function keyOf(path, body) {
  return path + "#" + createHash("sha1").update(body.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex").slice(0, 10);
}

export function fenceBlocks(src, path, { closed = closedGotchas(), ruled = loadRulings() } = {}) {
  const lang = langOf(path);
  if (!lang) return [];
  const blocks = [];
  let cur = null;
  for (const c of commentsOf(src, path, lang)) {
    if (!c.prose) { cur = null; continue; }
    const end = c.endLine ?? c.line;
    if (cur && c.line <= cur.end + 1) {
      cur.comments.push(c);
      cur.end = end;
    } else {
      cur = { path, start: c.line, end, comments: [c] };
      blocks.push(cur);
    }
  }
  const out = [];
  for (const b of blocks) {
    const body = b.comments.map((c) => c.body).join(" ");
    const cites = [...new Set([...body.matchAll(CITE_RE)].map((m) => Number(m[1])))].sort((x, y) => x - y);
    const fence = cites.length > 0 || FENCE_RE.test(body);
    if (!fence) continue;
    const key = keyOf(path, body);
    let why;
    if (cites.length) {
      const open = cites.filter((n) => !closed.has(n));
      why = open.length ? `cites §7.${open.join(", §7.")}, not closed in GOTCHA_TRIAGE` : null;
    } else {
      why = ruled.has(key) ? null : `uncited fence (${kclassOf(body)}), no ruling in ${RULINGS_PATH}`;
    }
    out.push({ key, path, start: b.start, end: b.end, body, cites, kclass: cites.length ? "cited" : kclassOf(body), loud: LOUD_RE.test(body), open: why !== null, why, ranges: b.comments.map((c) => c.range) });
  }
  return out;
}

export function openFenceRanges(src, path) {
  return fenceBlocks(src, path).filter((b) => b.open).flatMap((b) => b.ranges);
}

const CANARIES = [
  ["a.ts", "// never do x\nconst a = 1;", 1, 1],
  ["a.ts", "// Never do x\n// second line\nconst a = 1;", 1, 1],
  ["a.ts", "// plain\nconst a = 1;", 0, 0],
  ["a.ts", "// see §7.7\nconst a = 1;", 1, 0],
  ["a.ts", "// see §7.7 and §7.119\nconst a = 1;", 1, 1],
  ["a.ts", "// see PRD §7.13\nconst a = 1;", 0, 0],
  ["a.ts", "// see §7.99999\nconst a = 1;", 1, 1],
  ["a.ts", "// never x\n\n// never y\nconst a = 1;", 2, 2],
  ["a.sql", "SELECT 1; -- do not drop\nSELECT '-- never';", 1, 1],
  ["a.sh", "echo '# never'\n# load-bearing", 1, 1],
  ["a.ts", "const s = '// never';", 0, 0],
];

export function selfTest() {
  const closed = new Set([7]);
  const ruled = new Map();
  const bad = [];
  for (const [path, src, wantFences, wantOpen] of CANARIES) {
    const fb = fenceBlocks(src, "scripts/" + path, { closed, ruled });
    const open = fb.filter((b) => b.open).length;
    if (fb.length !== wantFences || open !== wantOpen) bad.push(`${path}: ${JSON.stringify(src)} → ${fb.length} fence(s), ${open} open; want ${wantFences}, ${wantOpen}`);
  }
  const [one] = fenceBlocks("// never do x\n", "scripts/a.ts", { closed, ruled });
  const ruledOne = fenceBlocks("// never do x\n", "scripts/a.ts", { closed, ruled: new Map([[one.key, "restates"]]) });
  if (ruledOne[0]?.open !== false) bad.push("a ruled key did not close its block");
  const other = fenceBlocks("// never do y\n", "scripts/a.ts", { closed, ruled: new Map([[one.key, "restates"]]) });
  if (other[0]?.open !== true) bad.push("a ruling closed a block whose key it does not name");
  const moved = fenceBlocks("// never do x\n", "scripts/b.ts", { closed, ruled: new Map([[one.key, "restates"]]) });
  if (moved[0]?.open !== true) bad.push("a ruling for one file closed the same text in another");
  return bad;
}
