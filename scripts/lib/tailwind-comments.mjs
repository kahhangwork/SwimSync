import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { ROOT, commentsOf } from "./comments.mjs";
import { thenNamed } from "./folder-names.mjs";

const APPS = {
  SwimChapterAdmin: { config: "tailwind.config.ts", input: "app/globals.css", dirs: ["app", "components", "lib"] },
  SwimChapterApp: { config: "tailwind.config.js", input: "global.css", dirs: ["app", "components", "features"] },
};

const [app, base, head] = process.argv.slice(2);
if (!APPS[app] || !base || !head) {
  console.error("usage: node scripts/lib/tailwind-comments.mjs <SwimChapterAdmin|SwimChapterApp> <base> <head>");
  process.exit(2);
}
const spec = APPS[app];
const bin = join(ROOT, app, "node_modules/.bin/tailwindcss");
if (!existsSync(bin)) { console.error(`✗ ${app}/node_modules is missing — npm ci in ${app}`); process.exit(2); }

const work = mkdtempSync(join(tmpdir(), "tw-comments-"));
let builds = 0;
function build(rev) {
  const dir = join(work, `b${builds++}`);
  const folder = execFileSync("git", ["-C", ROOT, "ls-tree", "--name-only", rev, "--", app], { encoding: "utf8" }).trim() || thenNamed(app);
  execFileSync("bash", ["-c", `mkdir -p "${dir}" && git -C "${ROOT}" archive "${rev}" "${folder}" | tar -x -C "${dir}"`]);
  const appDir = join(dir, folder);
  if (!existsSync(join(appDir, "node_modules"))) symlinkSync(join(ROOT, app, "node_modules"), join(appDir, "node_modules"));
  const css = execFileSync(bin, ["-c", spec.config, "-i", spec.input], { cwd: appDir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 << 20 });
  const selectors = new Set();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g)) {
    for (const s of m[1].split(",")) { const t = s.trim(); if (t.startsWith(".")) selectors.add(t); }
  }
  return { appDir, selectors };
}

function codeText(appDir) {
  let all = "";
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      if (e === "node_modules") continue;
      const p = join(d, e);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(tsx?|jsx?)$/.test(e)) {
        let t = readFileSync(p, "utf8");
        const rel = `${app}/${relative(appDir, p)}`;
        const cs = commentsOf(t, rel, "js").sort((a, b) => b.range[0] - a.range[0]);
        for (const c of cs) t = t.slice(0, c.range[0]) + " ".repeat(c.range[1] - c.range[0]) + t.slice(c.range[1]);
        all += t + "\n";
      }
    }
  };
  for (const d of spec.dirs) if (existsSync(join(appDir, d))) walk(join(appDir, d));
  return all;
}

const classOf = (sel) => sel.slice(1).match(/^(?:\\.|[^\s.:>+~\[\]()#])+/)?.[0].replace(/\\(.)/g, "$1") ?? "";

let rc = 0;
try {
  const a = build(base), b = build(head);
  const added = [...b.selectors].filter((s) => !a.selectors.has(s));
  const removed = [...a.selectors].filter((s) => !b.selectors.has(s));
  if (added.length) { rc = 1; console.log(`✗ ${app}: Tailwind gained ${added.length} selector(s): ${added.slice(0, 10).join(" ")}`); }
  const code = codeText(b.appDir);
  const used = removed.filter((s) => {
    const cls = classOf(s);
    if (!cls) return true;
    const esc = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|[\\s"'\`{])${esc}(?=$|[\\s"'\`}])`, "m").test(code);
  });
  if (used.length) { rc = 1; console.log(`✗ ${app}: removed selector(s) still used in code: ${used.slice(0, 10).join(" ")}`); }
  if (!rc) console.log(`✓ ${app}: Tailwind CSS differs only by ${removed.length} removed selector(s), none used in code${removed.length ? ": " + removed.slice(0, 12).join(" ") : ""}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exit(rc);
