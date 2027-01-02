import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { APPS, appOf, graphOf, isModule, routesReached } from "./ui-routes.mjs";
import { thenNamed } from "./folder-names.mjs";

export function tokensOf(added) {
  const found = new Set();
  for (const line of added) {
    if (/^\s*import\b/.test(line)) continue;
    for (const m of line.matchAll(/["'`>]([^"'`<>{}$\\&]{10,})(?=["'`<{&])/g)) for (const run of m[1].match(/[A-Za-z0-9][A-Za-z0-9 ,.-]{9,}/g) ?? []) if (/[a-z] [a-z]/i.test(run)) found.add(run.trim());
    for (const id of line.match(/\b[a-z]+[A-Z][A-Za-z0-9]{5,}\b/g) ?? []) found.add(id);
  }
  return [...found];
}

async function served(app, base, routes) {
  if (app === "app") {
    const html = await (await fetch(base)).text();
    const src = html.match(/src="([^"]*bundle[^"]*)"/)?.[1];
    if (!src) throw new Error(`no bundle in ${base}`);
    return [await (await fetch(new URL(src.replaceAll("&amp;", "&"), base).href)).text()];
  }
  const urls = new Set();
  for (const r of routes) {
    const html = await (await fetch(base + r.route.replaceAll(":param", "x"))).text();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\\ ]+\.js[^"'\\ ]*/g)) urls.add(new URL(m[0].replaceAll("&amp;", "&"), base).href);
  }
  return Promise.all([...urls].map(async (url) => (await fetch(url)).text()));
}

async function main([from, pidAdmin, pidApp]) {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  const git = (...a) => execFileSync("git", ["-C", root, ...a], { encoding: "utf8", maxBuffer: 1 << 26 });
  const graph = graphOf(root);
  const changed = git("diff", "--name-only", "--no-renames", from).split("\n").filter((f) => f && isModule(f) && existsSync(join(root, f)));
  const base = { admin: process.env.ADMIN_URL ?? "http://localhost:3000", app: process.env.EXPO_URL ?? "http://localhost:8081" };
  const pid = { admin: pidAdmin, app: pidApp };
  let bad = 0;
  for (const app of Object.keys(APPS)) {
    const files = changed.filter((f) => appOf(f) === app && routesReached(graph, f).length);
    if (!files.length) continue;
    const started = Date.parse(execFileSync("ps", ["-o", "lstart=", "-p", pid[app]], { encoding: "utf8", env: { ...process.env, LC_ALL: "C" } }).trim());
    const older = files.filter((f) => statSync(join(root, f)).mtimeMs >= started);
    if (!older.length) {
      console.log(`✓ ${app}: the dev server started after this change's last edit`);
      continue;
    }
    const routes = new Map(older.flatMap((f) => routesReached(graph, f, { inBrowser: true })).map((r) => [r.route, r]));
    const texts = await served(app, base[app], [...routes.values()]);
    for (const file of older) {
      const added = git("diff", "-U0", "-M", from, "--", thenNamed(file), file).split("\n").filter((l) => /^\+(?!\+\+ )/.test(l)).map((l) => l.slice(1));
      const fresh = tokensOf(added).filter((t) => spawnSync("git", ["-C", root, "grep", "-qF", "-e", t, from, "--", APPS[app], thenNamed(APPS[app])]).status === 1);
      const hit = fresh.find((t) => texts.some((js) => js.includes(t)));
      if (hit) console.log(`✓ ${file}: served, the bundle holds "${hit}"`);
      else {
        console.error(`✗ ${file}: edited after the ${app} dev server started, and the served bundle does not show the edit — restart that server, without CI=1 (§7.253)`);
        bad = 1;
      }
    }
  }
  process.exitCode = bad;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
