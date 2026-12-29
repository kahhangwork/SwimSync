import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const yaml = createRequire(new URL("../tools/eslint/package.json", import.meta.url))("js-yaml");
const workflow = yaml.load(readFileSync(new URL("../.github/workflows/ci.yml", import.meta.url), "utf8"));
const job = workflow.jobs["repo-invariants"];
const checkouts = job.steps.filter(s => s.uses?.startsWith("actions/checkout@"));
const checks = job.steps.filter(s => s.run?.includes("scripts/check-billing-freeze.sh"));
assert.equal(checkouts.length, 1);
assert.equal(checks.length, 1);
const [checkout] = checkouts;
const [check] = checks;
assert.ok(job.steps.indexOf(checkout) < job.steps.indexOf(check));
assert.equal(checkout.with["fetch-depth"], 0);
assert.equal(checkout.with.ref, undefined);
for (const part of [job, checkout, check]) {
  assert.equal(part.if, undefined, "Freeze coverage must run unconditionally");
  assert.equal(part["continue-on-error"] ?? false, false);
}
assert.equal(check.run.trim(), "scripts/check-billing-freeze.sh", "Run the checker without a fallback");
const mapping = check.env.FREEZE_BASE.trim().replace(/\s+/g, " ").match(
  /^\$\{\{ \(github\.event_name == 'pull_request' && github\.event\.([\w.]+)\) \|\| \(github\.event_name == 'push' && github\.event\.([\w.]+)\) \|\| '' \}\}$/
);
assert.ok(mapping, "Review the billing freeze event mapping");
const fields = { pull_request: mapping[1], push: mapping[2] };
const full = process.argv[2];
const tip = execFileSync("git", ["rev-parse", "HEAD~1"], { encoding: "utf8" }).trim();
for (const name of ["push", "pull_request"]) {
  for (const [base, status, output] of [
    [undefined, 2, "unknown base:"],
    [full, 1, "supabase/config.toml"],
    [tip, 0, "touches no billing path"],
  ]) {
    const event = name === "push" ? { before: base } : { pull_request: { base: { sha: base } } };
    const selected = fields[name].split(".").reduce((value, key) => value?.[key], event);
    const result = spawnSync(check.run.trim(), {
      encoding: "utf8",
      env: { ...process.env, FREEZE_BASE: selected ?? "" },
    });
    if (result.error) throw result.error;
    const log = result.stdout + result.stderr;
    const detail = `${name} base ${base}: ${log}`;
    assert.equal(result.status, status, detail);
    assert.ok(log.includes(output), detail);
  }
}
console.log("Freeze workflow: missing base, full range and docs alone passed for push and pull_request");
