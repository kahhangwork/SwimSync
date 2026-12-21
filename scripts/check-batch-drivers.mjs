import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { mkdtempSync, rmSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export function unionOf(slices, selected) {
  const all = [...new Set([...selected, ...slices.flat()])].sort();
  if (all.length > 15) throw Error("Combined selection over cap");
  return {all, extra:all.filter(name => !selected.includes(name))};
}

export function checkCoverage(slices, selected, record, base, nightly) {
  const missing = [...new Set(slices.flat())].filter(name => !selected.includes(name));
  if (missing.length) throw Error("Selection dropped " + missing.join(", "));
  if (record !== undefined) {
    const rows = record.trimEnd().split("\n");
    if (rows.at(-1) !== "COMPLETE") throw Error("Missing COMPLETE");
    if (rows[0] !== "base\t" + base) throw Error("Wrong base");
    if (rows.some(row => /^(offline|over-cap)\t/.test(row))) throw Error("offline or over-cap");
    if (!/^\d+$/.test(nightly) || rows[1] !== "nightly\t" + nightly) throw Error("Missing or changed nightly");
    const passed = rows.filter(row => row.endsWith("\tPASS")).map(row => row.split("\t")[0]);
    const failed = selected.filter(name => !passed.includes(name));
    if (failed.length) throw Error("Missing passes for " + failed.join(", "));
  }
  return selected.length;
}

function main(base, mode, retained, ...unused) {
  if (!/^[a-f0-9]{40}$/.test(base) || !["preview", "check", "union"].includes(mode) || !retained || unused.length)
    throw Error("Usage from root: node scripts/check-batch-drivers.mjs <full-base-sha> preview|check|union <selection-directory>");
  const run = (cmd, ...args) => execFileSync(cmd, args, {encoding: "utf8", stdio: ["ignore", "pipe", "inherit"]}).trim();
  const git = (...args) => run("git", ...args);
  const head = git("rev-parse", "HEAD");
  const stable = () => {
    if (git("status", "--porcelain", "--untracked-files=all") || git("rev-parse", "HEAD") !== head)
      throw Error("Checkout changed or dirty");
  };
  stable();
  git("merge-base", "--is-ancestor", base, head);
  const range = base + ".." + head;
  if (git("rev-list", "--merges", range) || git("log", "--format=%(trailers:key=Drivers)", range))
    throw Error("Review merges or user trailers separately");
  const commits = git("rev-list", range).split("\n").filter(Boolean);
  if (commits.length < 2 || git("log", "--format=%H", range, "--", "supabase", ".claude/skills/run-ui-playwright/drivers", "scripts", ".claude/hooks", ".githooks", ".github/workflows"))
    throw Error("Use ordinary verification for singletons, backend and verification infrastructure edits");
  const select = (...args) => run("scripts/drivers-for-change.sh", ...args).split("\n").filter(Boolean);
  const slices = commits.map(sha => {
    let names;
    try {
      names = readFileSync(join(retained, sha), "utf8").trim().split(/\s+/);
    } catch {
      throw Error("Missing retained selection for " + sha);
    }
    if (!names.every(name => /^[a-z0-9-]+$/.test(name))) throw Error("Invalid or empty app selection for " + sha);
    return [...names, ...select("--commit", sha)];
  });
  const scratch = mkdtempSync(join(tmpdir(), "batch-selection-"));
  let selected, nightly;
  try {
    process.env.NIGHTLY_OUT = join(scratch, "nightly");
    selected = select(base);
    try {
      nightly = readFileSync(process.env.NIGHTLY_OUT, "utf8").trim();
    } catch {
      throw Error("No integrated app runtime selection. Use ordinary checks.");
    }
    if (!/^\d+$/.test(nightly)) throw Error("Missing app nightly");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
  const tree = git("rev-parse", "HEAD^{tree}");
  const file = join(git("rev-parse", "--git-common-dir"), "swimsync-drivers", tree);
  let record;
  if (mode === "check") {
    try {
      record = readFileSync(file, "utf8");
    } catch {
      throw Error("Missing tree record or unreadable evidence");
    }
  }
  const {all, extra} = unionOf(slices, selected);
  if (mode === "union") {
    for (const name of all) {
      if (!/^[a-z0-9-]+$/.test(name) || !existsSync(".claude/skills/run-ui-playwright/drivers/verify-" + name + ".mjs"))
        throw Error("Unknown driver " + name);
    }
    checkCoverage([], selected, record, base, nightly);
    stable();
    console.log(JSON.stringify({mode, base, head, tree, nightly, selected, all, extra}));
    return;
  }
  const required = mode === "check" ? all : selected;
  const count = checkCoverage(slices, required, record, base, nightly);
  stable();
  console.log(mode, head, tree, "nightly", nightly, count, "drivers", required.join(" "));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main(...process.argv.slice(2));
  } catch (error) {
    console.error("Batch refused. Resolve the failure or split the group.", error.code === "ENOENT" ? "Missing app selection, tool or evidence." : error.message);
    process.exitCode = 1;
  }
}
