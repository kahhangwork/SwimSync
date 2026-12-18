import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { appOf, graphOf, isModule, isTest, listFiles, matches, routeOfFile, routesReached } from "./ui-routes.mjs";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const DRIVERS = ".claude/skills/run-ui-playwright/drivers";
const CAP = 15;
const NO_RUNTIME = /(\.md|\/eslint\.config\.mjs|\/vitest\.config\.ts|\/jest\.config\.js|\/tsconfig\.json|\/\.gitignore|\/\.env\.example|\.d\.ts)$/;
const USAGE = `usage: scripts/drivers-for-change.sh [--offline] [<base>]   the UI drivers this change needs (base: origin/main)
       scripts/drivers-for-change.sh --commit <sha>        the same question for one past commit, no nightly lookup
prints one driver per line on stdout; the reasoning goes to stderr
exit: 0 resolved (possibly none needed) · 1 refused: a UI file no driver visits · 2 cannot say
      3 more than ${CAP} drivers: only the last nightly's reds are printed (often none); the next nightly checks the rest (user, 2026-12-18)
A refusal is answered by a person, in a trailer on the LAST commit:   Drivers: admin-lesson-detail, cancel-lesson`;

const git = (...args) => execFileSync("git", ["-C", ROOT, ...args], { encoding: "utf8", maxBuffer: 1 << 26 });
const lines = (s) => s.split("\n").filter(Boolean);
const list = (cell) => (cell === "-" ? [] : cell.split(","));

export function readRoutes(tsv) {
  return lines(tsv)
    .slice(1)
    .map((l) => l.split("\t"))
    .map(([app, route, drivers, named]) => ({ app, route, opens: list(drivers), names: list(named) }));
}

export function tableOf(routesTsv, visitsTsv, known) {
  const only = (r) => ({ ...r, opens: r.opens.filter((d) => known.has(d)), names: r.names.filter((d) => known.has(d)) });
  return [...readRoutes(routesTsv), ...readRoutes(visitsTsv)].map(only);
}

export function driversOf(table, { app, route }) {
  const rows = table.filter((r) => r.app === app && matches(r.route, route));
  return { opens: [...new Set(rows.flatMap((r) => r.opens))], names: [...new Set(rows.flatMap((r) => r.names))] };
}

export function resolve({ files, graph, table, known }) {
  const opens = new Set();
  const names = new Set();
  const notes = [];
  const refused = [];
  for (const file of files) {
    const driver = file.match(/\/verify-(.+)\.mjs$/)?.[1];
    if (driver && file.startsWith(DRIVERS) && known.has(driver)) {
      opens.add(driver);
      notes.push(`${file} → itself`);
      continue;
    }
    if (!appOf(file) || isTest(file) || NO_RUNTIME.test(file)) continue;
    const gone = !graph.files.includes(file);
    const own = routeOfFile(file);
    if (gone && own?.kind !== "page" && !routesReached(graph, file).length) {
      notes.push(`${file} → deleted; whatever imported it changed too`);
      continue;
    }
    if (!isModule(file)) {
      refused.push(`${file}: not a module, so no import says which screens it reaches`);
      continue;
    }
    const routes = routesReached(graph, file);
    if (!routes.length) {
      if (graph.types.has(file) && !graph.runtime.has(file)) notes.push(`${file} → types only, nothing runs`);
      else refused.push(`${file}: no screen imports it`);
      continue;
    }
    const bare = [];
    let hit = 0;
    for (const r of routes) {
      const d = driversOf(table, r);
      if (!d.opens.length && !d.names.length) {
        bare.push(r.route);
        continue;
      }
      hit++;
      (d.opens.length ? d.opens : d.names).forEach((x) => opens.add(x));
      if (d.opens.length) d.names.forEach((x) => names.add(x));
    }
    const at = routes.map((r) => `${r.app}:${r.route}`);
    if (!hit) refused.push(`${file}: no driver visits ${at.join(", ")}`);
    else notes.push(`${file} → ${at.length > 4 ? `${at.slice(0, 4).join(", ")} and ${at.length - 4} more` : at.join(", ")}${bare.length ? ` (no driver visits ${bare.join(", ")})` : ""}`);
  }
  return { opens: [...opens].sort(), names: [...names].filter((n) => !opens.has(n)).sort(), notes, refused };
}

export function choose({ opens, names, refused }, extra, named) {
  const why = [...refused];
  let picked = [...new Set([...opens, ...names, ...extra])];
  let left = [];
  if (picked.length > CAP) {
    picked = [...new Set([...opens, ...extra])];
    left = names.filter((n) => !extra.includes(n));
  }
  const over = picked.length > CAP ? `${picked.length} drivers, more than ${CAP}: ${picked.join(", ")}` : null;
  if (named.length && (why.length || over)) return { drivers: [...new Set([...(over ? [] : picked), ...named, ...extra])].sort(), left, why: over ? [...why, over] : why, byHand: true, over: null };
  if (over && !why.length) return { drivers: [...new Set(extra)].sort(), left, why, byHand: false, over };
  return { drivers: [...new Set([...picked, ...named, ...extra])].sort(), left, why: over ? [...why, over] : why, byHand: false, over: null };
}

export function failedIn(log) {
  const body = log.split("\n").map((l) => l.replace(/^.*?\d{4}-\d\d-\d\dT[\d:.]+Z ?/, "").replace(/\x1b\[[0-9;]*m/g, ""));
  const at = body.findIndex((l) => /^✗ \d+ of \d+ driver\(s\) failed:/.test(l));
  if (at < 0) return null;
  const out = [];
  for (const l of body.slice(at + 1)) {
    const m = l.match(/^ {4}([a-z0-9-]+)/);
    if (!m) break;
    out.push(m[1]);
  }
  return out.length ? out : null;
}

function nightlyReds() {
  const gh = (...args) => execFileSync("gh", args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] });
  const runs = JSON.parse(gh("run", "list", "--workflow=ui-drivers.yml", "--event=schedule", "--status=completed", "--limit=10", "--json", "databaseId,conclusion"));
  const last = runs.find((r) => ["success", "failure"].includes(r.conclusion));
  if (!last) throw new Error("no finished scheduled nightly in the last 10 runs");
  if (last.conclusion === "success") return { id: last.databaseId, reds: [] };
  const reds = failedIn(gh("run", "view", String(last.databaseId), "--log-failed"));
  if (!reds) throw new Error(`nightly ${last.databaseId} is red and its log names no driver — read it`);
  return { id: last.databaseId, reds };
}

function main(argv) {
  const say = (s) => process.stderr.write(`${s}\n`);
  if (argv.includes("-h") || argv.includes("--help")) return say(USAGE), 0;
  const offline = argv.includes("--offline");
  const commit = argv[0] === "--commit" ? argv[1] : null;
  const rest = commit ? argv.slice(2) : argv.filter((a) => a !== "--offline");
  if (rest.length > 1 || rest.some((a) => a.startsWith("-")) || (argv[0] === "--commit" && !commit)) return say(USAGE), 2;

  const known = new Set(readdirSync(join(ROOT, DRIVERS)).map((f) => f.match(/^verify-(.+)\.mjs$/)?.[1]).filter(Boolean));
  const visits = join(ROOT, DRIVERS, "driver-visits.tsv");
  const table = tableOf(readFileSync(join(ROOT, DRIVERS, "driver-routes.tsv"), "utf8"), existsSync(visits) ? readFileSync(visits, "utf8") : "", known);
  let files, graph, trailers;
  if (commit) {
    files = lines(git("diff", "--name-only", "--no-renames", `${commit}^`, commit));
    trailers = "";
    const dir = mkdtempSync(join(tmpdir(), "drivers-for-change-"));
    try {
      execFileSync("bash", ["-c", 'set -o pipefail; git -C "$1" archive "$2" -- SwimSyncAdmin SwimSyncApp | tar -x -C "$3"', "-", ROOT, commit, dir]);
      graph = graphOf(dir, listFiles(dir, false));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } else {
    const from = git("merge-base", rest[0] ?? "origin/main", "HEAD").trim();
    files = [...new Set([...lines(git("diff", "--name-only", "--no-renames", from)), ...lines(git("ls-files", "--others", "--exclude-standard"))])];
    trailers = git("log", "-1", "--format=%(trailers:key=Drivers,valueonly)", "HEAD");
    graph = graphOf(ROOT);
  }

  const named = process.env.SWIMSYNC_UNATTENDED ? [] : [...new Set(trailers.split(/[\s,]+/).filter(Boolean))];
  const unknown = named.filter((n) => !known.has(n));
  if (unknown.length) return say(`✗ the Drivers: trailer names no such driver: ${unknown.join(", ")}`), 2;

  const found = resolve({ files, graph, table, known });
  found.notes.forEach((n) => say(`  ${n}`));
  const ui = files.some((f) => appOf(f) && !isTest(f) && !NO_RUNTIME.test(f));
  let extra = [];
  if (ui && !commit && !offline) {
    try {
      const night = nightlyReds();
      extra = night.reds.filter((r) => known.has(r));
      say(extra.length ? `  nightly ${night.id} is red → adding ${extra.join(", ")}` : `  nightly ${night.id} is green`);
      if (process.env.NIGHTLY_OUT) writeFileSync(process.env.NIGHTLY_OUT, `${night.id}\n`);
    } catch (e) {
      return say(`✗ cannot read the last nightly: ${String(e.stderr || e.message).trim()}\n  --offline skips this and says so`), 2;
    }
  }
  if (offline) say("  ⚠ --offline: the last nightly was not read");
  const pick = choose(found, extra, named);
  if (pick.over) {
    say(`↷ over the cap: ${pick.over}`);
    say(pick.drivers.length ? `  Only the last nightly's reds run here: ${pick.drivers.join(", ")}. The next nightly checks the rest.` : "  None are run here. The change lands and the next nightly checks it.");
    if (pick.drivers.length) process.stdout.write(`${pick.drivers.join("\n")}\n`);
    return 3;
  }
  if (pick.left.length) say(`  not run, they only name the path: ${pick.left.join(", ")}`);
  if (pick.why.length) {
    say(`${pick.byHand ? "  named by hand, because" : "✗ refused"}:`);
    pick.why.forEach((w) => say(`    ${w}`));
    if (!pick.byHand) return say("  A person names the drivers in a trailer on the last commit:  Drivers: <name>, <name>"), 1;
  }
  if (!pick.drivers.length) say("✓ no screen changed: no driver needed");
  else process.stdout.write(`${pick.drivers.join("\n")}\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
