import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";

export const APPS = { admin: "SwimChapterAdmin", app: "SwimChapterApp" };
const EXTS = ["", ".tsx", ".ts", ".web.tsx", ".web.ts", ".jsx", ".js", ".mjs", "/index.tsx", "/index.ts"];
const MODULE = /\.(tsx?|jsx?|mjs)$/;
const TEST = /\.(test|spec|fixture)\.[a-z]+$|(^|\/)(__tests__|__mocks__|test)\//;

export const isTest = (file) => TEST.test(file);
export const isModule = (file) => MODULE.test(file) && !isTest(file);
export const appOf = (file) => Object.keys(APPS).find((a) => file.startsWith(`${APPS[a]}/`)) ?? null;

const segments = (path) =>
  path
    .split("/")
    .filter((s) => s && !/^\(.*\)$/.test(s))
    .map((s) => (/^\[.*\]$/.test(s) ? ":param" : s));

export function routeOfFile(file) {
  const app = appOf(file);
  if (!app || isTest(file)) return null;
  const rel = file.slice(`${APPS[app]}/app/`.length);
  if (!file.startsWith(`${APPS[app]}/app/`)) return null;
  if (app === "admin") {
    const m = rel.match(/^(?:(.*)\/)?(page|layout|template|error|loading|not-found)\.tsx$/);
    if (!m) return null;
    return { app, kind: m[2] === "page" ? "page" : "layout", route: "/" + segments(m[1] ?? "").join("/"), dir: m[1] ?? "" };
  }
  const m = rel.match(/^(?:(.*)\/)?([^/]+)\.tsx$/);
  if (!m) return null;
  if (m[2].startsWith("_layout") || m[2].startsWith("+")) return { app, kind: "layout", route: "/" + segments(m[1] ?? "").join("/"), dir: m[1] ?? "" };
  return { app, kind: "page", route: "/" + segments([m[1] ?? "", m[2] === "index" ? "" : m[2]].join("/")).join("/"), dir: m[1] ?? "" };
}

export function matches(visited, route) {
  const v = segments(visited);
  const r = segments(route);
  return v.length === r.length && r.every((s, i) => s === ":param" || s === v[i]);
}

export function listFiles(root, git = true) {
  const out = git
    ? execFileSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ...Object.values(APPS)], { encoding: "utf8", maxBuffer: 1 << 26 }).split("\0")
    : execFileSync("find", Object.values(APPS).concat(["-type", "f"]), { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 }).split("\n");
  return out.filter((f) => f && existsSync(join(root, f)));
}

function importsOf(src) {
  const found = [];
  for (const m of src.matchAll(/\b(import|export)\s+(type\s+)?([^;"'`]*?\sfrom\s*)?["']([^"']+)["']/g)) found.push({ spec: m[4], typeOnly: Boolean(m[2]) && !/\b(import|export)\b/.test(m[3] ?? "") });
  for (const m of src.matchAll(/\b(?:import|require)\s*\(\s*["']([^"']+)["']/g)) found.push({ spec: m[1], typeOnly: false });
  return found;
}

const handlerOf = (path) => `SwimChapterAdmin/app${path}/route.ts`;

export function graphOf(root, files = listFiles(root)) {
  const have = new Set(files);
  const runtime = new Map();
  const types = new Map();
  const add = (map, to, from) => {
    if (!map.has(to)) map.set(to, new Set());
    map.get(to).add(from);
  };
  const called = new Map();
  for (const file of files.filter(isModule)) {
    const src = readFileSync(join(root, file), "utf8");
    const app = APPS[appOf(file)];
    for (const { spec, typeOnly } of importsOf(src)) {
      if (!/^(\.|@\/)/.test(spec)) continue;
      const target = spec.startsWith("@/") ? `${app}/${spec.slice(2)}` : normalize(join(dirname(file), spec));
      for (const ext of EXTS) if (have.has(target + ext)) add(typeOnly ? types : runtime, target + ext, file);
    }
    if (app === APPS.admin) for (const m of src.matchAll(/["'`](\/api\/[a-z0-9/-]+?)\/?["'`?]/g)) if (handlerOf(m[1]) !== file) add(called, handlerOf(m[1]), file);
  }
  return { files, runtime, types, called };
}

export function routesReached(graph, file, { inBrowser = false } = {}) {
  const pages = graph.files.map((f) => ({ file: f, at: routeOfFile(f) })).filter((x) => x.at?.kind === "page");
  const seen = new Set([file]);
  const queue = [file];
  const reached = new Map();
  while (queue.length) {
    const at = queue.pop();
    const here = routeOfFile(at);
    if (here?.kind === "page") reached.set(`${here.app}\t${here.route}`, here);
    if (here?.kind === "layout") {
      for (const { at: p } of pages) if (p.app === here.app && (here.dir === "" || `${p.dir}/`.startsWith(`${here.dir}/`))) reached.set(`${p.app}\t${p.route}`, p);
    }
    for (const next of [...(graph.runtime.get(at) ?? []), ...(inBrowser ? [] : (graph.called.get(at) ?? []))]) if (!seen.has(next)) seen.add(next) && queue.push(next);
  }
  return [...reached.values()];
}
