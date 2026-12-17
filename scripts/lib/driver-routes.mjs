import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, commentsOf } from "./comments.mjs";
import { APPS, listFiles, matches, routeOfFile } from "./ui-routes.mjs";

const DIR = join(ROOT, ".claude/skills/run-ui-playwright/drivers");
const OUT = join(DIR, "driver-routes.tsv");

function code(src, path) {
  let out = src;
  for (const c of commentsOf(src, path, "js")) {
    const [s, e] = c.range;
    out = out.slice(0, s) + out.slice(s, e).replace(/[^\n]/g, " ") + out.slice(e);
  }
  return out;
}

const PAGES = listFiles(ROOT).map(routeOfFile).filter((r) => r?.kind === "page");

function ownersOf(path, src) {
  const exists = Object.keys(APPS).filter((a) => PAGES.some((p) => p.app === a && matches(path, p.route)));
  const uses = { admin: /\bADMIN\b|\bloginAdmin\b/.test(src), app: /\bEXPO\b|\bloginExpo\b/.test(src) };
  const used = exists.filter((a) => uses[a]);
  return used.length ? used : exists;
}

export function namedRoutesOf(src) {
  const found = new Set();
  const paths = [...src.matchAll(/["'`](\/[a-z][a-z0-9-]*(?:\/[a-z0-9-]+)*)["'`]/g)].map((m) => m[1]);
  for (const m of src.matchAll(/(?<![\\\w])\/((?:\\\/[a-z][a-z0-9-]*)+)[$/]/g)) paths.push(m[1].replaceAll("\\/", "/"));
  for (const path of paths) for (const app of ownersOf(path, src)) found.add(`${app}\t${path}`);
  return found;
}

export function routesOf(src) {
  const found = new Set();
  const norm = (p) => p.split(/[?#]/)[0].replace(/\$\{[^}]*\}/g, ":param").replace(/\/+$/, "") || "/";
  for (const m of src.matchAll(/\$\{(ADMIN|EXPO)\}(\/(?:\([a-z-]+\)|\$\{[^}]*\}|[^`"' ()\n])*)?/g)) found.add(`${m[1] === "ADMIN" ? "admin" : "app"}\t${norm(m[2] ?? "/")}`);
  for (const m of src.matchAll(/(\baside\s+a\[)?\bhref="(\/[a-z0-9/-]*)"/g)) {
    for (const app of m[1] ? ["admin"] : ownersOf(norm(m[2]), src)) found.add(`${app}\t${norm(m[2])}`);
  }
  return found;
}

export function build() {
  const map = new Map();
  const row = (r) => map.get(r) ?? map.set(r, { opens: [], names: [] }).get(r);
  for (const f of readdirSync(DIR).filter((n) => /^verify-.+\.mjs$/.test(n)).sort()) {
    const driver = f.replace(/^verify-|\.mjs$/g, "");
    const src = code(readFileSync(join(DIR, f), "utf8"), `.claude/skills/run-ui-playwright/drivers/${f}`);
    const opens = routesOf(src);
    for (const r of opens) row(r).opens.push(driver);
    for (const r of namedRoutesOf(src)) if (!opens.has(r)) row(r).names.push(driver);
  }
  const rows = [...map].sort(([a], [b]) => a.localeCompare(b)).map(([r, d]) => `${r}\t${d.opens.join(",") || "-"}\t${d.names.join(",") || "-"}`);
  return ["app\troute\tdrivers\tnamed", ...rows].join("\n") + "\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const canary = routesOf("await page.goto(`${ADMIN}/students?tab=x`); await page.goto(`${EXPO}/(coach)/schedule/${id}`); aside a[href=\"/dashboard\"]");
  const want = ["admin\t/students", "app\t/(coach)/schedule/:param", "admin\t/dashboard"];
  if (want.some((w) => !canary.has(w))) { console.error(`✗ route canary failed: got ${[...canary].join(" | ")}`); process.exit(2); }
  const named = namedRoutesOf('loginAdmin(page); visit("/history"); settles(() => /\\/holidays/.test(x)); say("not a /path here"); go("/no-such-page")');
  if ([...named].sort().join("|") !== "admin\t/history|admin\t/holidays") { console.error(`✗ named-route canary failed: got ${[...named].join(" | ")}`); process.exit(2); }
  const next = build();
  const n = next.split("\n").filter(Boolean).length - 1;
  if (n < 40) { console.error(`✗ mapped ${n} routes (need ≥40) — the check is broken`); process.exit(2); }
  if (process.argv[2] === "--write") { writeFileSync(OUT, next); console.log(`✓ driver-routes.tsv rewritten: ${n} routes`); process.exit(0); }
  const have = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (have !== next) {
    console.log("✗ driver-routes.tsv is stale — a driver gained or lost a route. Run scripts/check-driver-routes.sh --write and commit it.\n  Before crediting a driver with covering a page, read its row here (§7.236).");
    process.exit(1);
  }
  console.log(`✓ driver-routes.tsv matches the drivers: ${n} routes`);
}
