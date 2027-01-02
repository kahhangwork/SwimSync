import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { nowNamed, thenNamed } from "./folder-names.mjs";
import { APPS, appOf, graphOf, isModule, isTest, listFiles, matches, routeOfFile, routesReached } from "./ui-routes.mjs";

const ROOT = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const DRIVERS = ".claude/skills/run-ui-playwright/drivers";
const NO_RUNTIME = /(\.md|\/eslint\.config\.mjs|\/vitest\.config\.ts|\/jest\.config\.js|\/tsconfig\.json|\/\.gitignore|\/\.env\.example|\.d\.ts)$/;
const USAGE = `usage: scripts/drivers-for-change.sh [<base>]  (default origin/main)
       scripts/drivers-for-change.sh --commit <sha>
Print optional local driver suggestions. Coverage gaps go to stderr. No network access.`;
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

export function choose({ opens, names }) {
  return [...new Set([...opens, ...names])].sort();
}

function main(argv) {
  const say = (s) => process.stderr.write(`${s}\n`);
  if (argv.includes("-h") || argv.includes("--help")) return say(USAGE), 0;
  if (argv[0] === "--commit" && argv.length !== 2) return say(USAGE), 2;
  const commit = argv[0] === "--commit" ? argv[1] : null;
  const rest = commit ? argv.slice(2) : argv.filter((a) => a !== "--offline");
  if (rest.length > 1 || rest.some((a) => a.startsWith("-")) || (argv[0] === "--commit" && !commit)) return say(USAGE), 2;

  const known = new Set(readdirSync(join(ROOT, DRIVERS)).map((f) => f.match(/^verify-(.+)\.mjs$/)?.[1]).filter(Boolean));
  const visits = join(ROOT, DRIVERS, "driver-visits.tsv");
  const table = tableOf(readFileSync(join(ROOT, DRIVERS, "driver-routes.tsv"), "utf8"), existsSync(visits) ? readFileSync(visits, "utf8") : "", known);
  let files, graph;
  if (commit) {
    files = lines(git("diff", "--name-only", "--no-renames", `${commit}^`, commit));
    const dir = mkdtempSync(join(tmpdir(), "drivers-for-change-"));
    try {
      const folders = Object.values(APPS).map((now) => (git("ls-tree", "--name-only", commit, "--", now).trim() ? now : thenNamed(now)));
      execFileSync("bash", ["-c", 'set -o pipefail; git -C "$1" archive "$2" -- "${@:4}" | tar -x -C "$3"', "-", ROOT, commit, dir, ...folders]);
      for (const was of folders) if (nowNamed(was) !== was) renameSync(join(dir, was), join(dir, nowNamed(was)));
      graph = graphOf(dir, listFiles(dir, false));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  } else {
    graph = graphOf(ROOT);
    const from = git("merge-base", rest[0] ?? "origin/main", "HEAD").trim();
    files = [...new Set([...lines(git("diff", "--name-only", "--no-renames", from)), ...lines(git("ls-files", "--others", "--exclude-standard"))])];
  }
  const found = resolve({ files: [...new Set(files.map(nowNamed))], graph, table, known });
  found.notes.forEach(n => say("  " + n));
  found.refused.forEach(n => say("⚠ Coverage gap: " + n));
  const drivers = choose(found);
  if (process.env.SWIMSYNC_UNATTENDED === "1") {
    if (found.refused.length) return 1;
    if (drivers.length > 15) return say("Overnight limit exceeded. Leave regression to CI."), 3;
  }
  if (drivers.length) process.stdout.write(drivers.join("\n") + "\n");
  else say("No mapped drivers selected.");
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main(process.argv.slice(2));
