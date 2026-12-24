import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { listFiles, matches, routeOfFile } from "./ui-routes.mjs";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const DIR = ".claude/skills/run-ui-playwright/drivers";
export const OUT = join(ROOT, DIR, "driver-visits.tsv");
const HEAD = "app\troute\tdrivers\tnamed";
const USAGE = `usage: scripts/driver-visits.sh <run-dir>          rebuild driver-visits.tsv from a finished driver run
       scripts/driver-visits.sh --nightly [<run-id>]  the same, from a nightly's ui-driver-run artifact (default: the latest finished)
A driver that PASSED in the run replaces its rows; any other keeps the rows it had. Each passing driver must have
recorded at least one page (lib.mjs writes shots-<driver>/visits.txt), or nothing is written.
exit: 0 written · 1 a passing driver recorded nothing · 2 cannot say`;

export function routeOfVisit(line, pages) {
  const [app, raw] = line.split("\t");
  if (!["admin", "app"].includes(app) || !raw?.startsWith("/")) return null;
  const path = raw.replace(/\/+$/, "") || "/";
  const hits = pages.filter((p) => p.app === app && matches(path, p.route));
  if (!hits.length) return { app, route: null, path };
  const params = (r) => r.split("/").filter((s) => s === ":param").length;
  return { app, route: hits.sort((a, b) => params(a.route) - params(b.route))[0].route, path };
}

export function passedIn(summary) {
  return new Set([...summary.matchAll(/^\| ([a-z0-9-]+) \| PASS \|/gm)].map((m) => m[1]));
}

export function readVisits(tsv) {
  const rows = new Map();
  for (const line of tsv.split("\n").filter(Boolean).slice(1)) {
    const [app, route, drivers] = line.split("\t");
    for (const d of drivers === "-" ? [] : drivers.split(",")) {
      if (!rows.has(d)) rows.set(d, new Set());
      rows.get(d).add(`${app}\t${route}`);
    }
  }
  return rows;
}

export function writeVisits(byDriver) {
  const byRoute = new Map();
  for (const [d, routes] of byDriver) for (const r of routes) (byRoute.get(r) ?? byRoute.set(r, new Set()).get(r)).add(d);
  const rows = [...byRoute].sort(([a], [b]) => a.localeCompare(b)).map(([r, ds]) => `${r}\t${[...ds].sort().join(",")}\t-`);
  return [HEAD, ...rows].join("\n") + "\n";
}

export function merge({ old, runDir, known, pages }) {
  const passed = passedIn(readFileSync(join(runDir, "summary.md"), "utf8"));
  const next = new Map([...old].filter(([d]) => known.has(d)));
  const empty = [];
  const unmapped = new Set();
  for (const d of [...passed].filter((x) => known.has(x)).sort()) {
    const file = join(runDir, `shots-${d}`, "visits.txt");
    const visits = existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [];
    const routes = new Set();
    for (const line of visits) {
      const at = routeOfVisit(line, pages);
      if (!at) continue;
      if (at.route) routes.add(`${at.app}\t${at.route}`);
      else unmapped.add(`${at.app}:${at.path}`);
    }
    if (!routes.size) empty.push(d);
    else next.set(d, routes);
  }
  return { next, passed, empty, unmapped: [...unmapped].sort() };
}

function download(id) {
  const gh = (...args) => execFileSync("gh", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const run = id ?? JSON.parse(gh("run", "list", "--workflow=ui-drivers.yml", "--event=schedule", "--status=completed", "--limit=1", "--json", "databaseId"))[0]?.databaseId;
  if (!run) throw new Error("no finished nightly found");
  const dir = mkdtempSync(join(tmpdir(), "driver-visits-"));
  gh("run", "download", String(run), "-n", "ui-driver-run", "-D", dir);
  return { run, dir };
}

function main(argv) {
  const say = (s) => process.stderr.write(`${s}\n`);
  if (!argv.length || argv.length > 2 || argv.includes("-h") || argv.includes("--help")) return say(USAGE), argv.length ? 0 : 2;
  let runDir = argv[0];
  let cleanup = null;
  if (argv[0] === "--nightly") {
    try {
      const got = download(argv[1]);
      say(`  nightly ${got.run}: artifact downloaded`);
      runDir = cleanup = got.dir;
    } catch (e) {
      return say(`✗ cannot download the nightly's artifact: ${String(e.stderr || e.message).trim()}`), 2;
    }
  } else if (argv.length > 1) return say(USAGE), 2;
  try {
    if (!existsSync(join(runDir, "summary.md"))) return say(`✗ ${runDir} has no summary.md, so which drivers passed is unknown`), 2;
    const known = new Set(readdirSync(join(ROOT, DIR)).map((f) => f.match(/^verify-(.+)\.mjs$/)?.[1]).filter(Boolean));
    const pages = listFiles(ROOT).map(routeOfFile).filter((r) => r?.kind === "page");
    const old = readVisits(existsSync(OUT) ? readFileSync(OUT, "utf8") : HEAD);
    const { next, passed, empty, unmapped } = merge({ old, runDir, known, pages });
    if (unmapped.length) say(`  no page file matches these visited paths: ${unmapped.join(", ")}`);
    if (empty.length) return say(`✗ passed but recorded no page: ${empty.join(", ")} — is lib.mjs's visit recorder in that run? Nothing written.`), 1;
    if (!passed.size) return say("✗ no driver passed in that run: nothing to learn from it"), 2;
    const kept = [...next.keys()].filter((d) => !passed.has(d));
    writeFileSync(OUT, writeVisits(next));
    say(`✓ driver-visits.tsv: ${passed.size} driver(s) observed${kept.length ? `, ${kept.length} kept from before (${kept.join(", ")})` : ""}`);
    const missing = [...known].filter((d) => !next.has(d)).sort();
    if (missing.length) say(`  ${missing.length} of ${known.size} driver(s) never observed yet: they have not passed in any run read so far`);
    return 0;
  } finally {
    if (cleanup) rmSync(cleanup, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
