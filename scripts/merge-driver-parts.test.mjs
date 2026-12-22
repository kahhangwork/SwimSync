import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { allDrivers, mergeParts } from "./merge-driver-parts.mjs";

const RUNNER = join(dirname(fileURLToPath(import.meta.url)), "../.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh");
const list = (...args) => execFileSync("bash", [RUNNER, ...args, "--list"], { encoding: "utf8" }).trim().split("\n");
const HEAD = "Real clock\n\n| driver | result | score | secs |\n|---|---|---|---|\n";

function run(parts, expected) {
  const root = mkdtempSync(join(tmpdir(), "driver-parts-"));
  for (const [part, files] of Object.entries(parts)) {
    mkdirSync(join(root, "parts", part), { recursive: true });
    for (const [f, body] of Object.entries(files)) writeFileSync(join(root, "parts", part, f), body);
  }
  const outDir = join(root, "out");
  const got = mergeParts({ partsDir: join(root, "parts"), outDir, expected });
  return { ...got, outDir, summary: readFileSync(join(outDir, "summary.md"), "utf8") };
}
const pass = (...names) => HEAD + names.map((n) => `| ${n} | PASS | 3/3 | 9 |\n`).join("");

test("the nightly's five parts cover every driver exactly once", () => {
  const all = [1, 2, 3, 4, 5].flatMap((i) => list("--shard", `${i}/5`));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual([...all].sort(), allDrivers());
  assert.deepEqual(list().sort(), allDrivers());
});

test("the workflow splits into as many parts as the runner is told", () => {
  const yml = readFileSync(join(dirname(RUNNER), "../../../../.github/workflows/ui-drivers.yml"), "utf8");
  assert.match(yml, /\|\| '\[1,2,3,4,5\]'\)/);
  assert.match(yml, /SHARD: \$\{\{ matrix\.part \}\}\/\$\{\{ strategy\.job-total \}\}/);
});

test("the runner refuses a bad part, and a part with --only", () => {
  for (const args of [["--shard", "6/5"], ["--shard", "0/5"], ["--shard", "x"], ["--shard", "1/5", "--only", "levels"]])
    assert.equal(spawnSync("bash", [RUNNER, ...args, "--list"]).status, 2, args.join(" "));
});

test("two green parts are green, sorted, with logs and notes kept", () => {
  const r = run({
    "p-1": { "summary.md": `${pass("b")}\n⚠ b: raise the floor\n`, "functions.log": "one", "b.log": "B" },
    "p-2": { "summary.md": pass("a"), "functions.log": "two", "a.log": "A" },
  }, ["a", "b"]);
  assert.equal(r.ok, true);
  assert.ok(r.summary.indexOf("| a |") < r.summary.indexOf("| b |"));
  assert.match(r.summary, /⚠ b: raise the floor/);
  assert.match(readFileSync(join(r.outDir, "functions.log"), "utf8"), /p-1[^]*one[^]*p-2[^]*two/);
  assert.ok(existsSync(join(r.outDir, "a.log")) && existsSync(join(r.outDir, "b.log")));
});

test("a failed driver, a missing part and a part with no summary are red", () => {
  for (const result of ["FAIL", "FAIL (check total: 2 of 3)", "TIMEOUT", "ABORT (auth)"]) {
    const bad = run({ p: { "summary.md": `${HEAD}| a | ${result} | 2/3 | 9 |\n` } }, ["a"]);
    assert.equal(bad.ok, false, result);
    assert.deepEqual(bad.failed, ["a"]);
  }
  const gone = run({ p: { "summary.md": pass("a") } }, ["a", "b"]);
  assert.equal(gone.ok, false);
  assert.match(gone.summary, /\| b \| NOT RUN \|/);
  assert.match(gone.summary, /1 of 2 driver\(s\) never ran/);
  assert.equal(run({ p: { "functions.log": "x" } }, ["a"]).ok, false);
  assert.equal(run({}, ["a"]).ok, false);
});

test("a driver reported twice, an unknown driver and an empty expectation are red", () => {
  assert.equal(run({ p: { "summary.md": pass("a") }, q: { "summary.md": pass("a") } }, ["a"]).ok, false);
  assert.equal(run({ p: { "summary.md": pass("a", "z") } }, ["a"]).ok, false);
  assert.equal(run({ p: { "summary.md": HEAD } }, []).ok, false);
});
