import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"]) delete process.env[key];
const cwd = mkdtempSync(join(tmpdir(), "driver-runner-test-"));
try {
  const git = (...args) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", "-c", "user.name=test", "-c", "user.email=test", "-c", "commit.gpgsign=false", ...args], {cwd, encoding: "utf8"}).trim();
  const put = (file, body) => writeFileSync(join(cwd, file), body, {mode: 0o755});
  const commit = message => {
    git("add", "scripts", "table");
    git("commit", "-qm", message);
    return git("rev-parse", "HEAD");
  };
  git("init", "-q");
  mkdirSync(join(cwd, "scripts"));
  put("scripts/drivers-for-change.sh", '#!/bin/sh\necho "Coverage gap: missing" >&2\nif [ -n "$LIMIT" ]; then exit 3; fi\nif [ -n "$ALL" ]; then echo three; fi\nif [ -z "$EMPTY" ]; then printf "one\\ntwo\\n"; fi\n');
  const drivers = ".claude/skills/run-ui-playwright/drivers";
  mkdirSync(join(cwd, drivers), {recursive:true});
  mkdirSync(join(cwd, "scripts/lib"));
  mkdirSync(join(cwd, ".git/bin"));
  copyFileSync(fileURLToPath(new URL("./run-change-drivers.sh", import.meta.url)), join(cwd, "scripts/run-change-drivers.sh"));
  for (const name of ["one", "two", "three"]) put(drivers + "/verify-" + name + ".mjs", "");
  put(".git/bin/lsof", '#!/bin/sh\nif [ "$1" = -a ]; then echo "n$PWD/app"; else echo 1; fi\n');
  put("scripts/lib/bundle-proof.mjs", "if (process.env.STALE) process.exit(1);");
  put(drivers + "/run-all-drivers.sh", '#!/bin/sh\ntest "$1" = --only && test "$2" != "$FAIL_DRIVER"\n');
  put(drivers + "/check-driver-floors.sh", "#!/bin/sh\necho 3/3\n");
  put(drivers + "/driver-check-floors.tsv", "");
  git("add", drivers);
  put("table", "initial");
  const start = commit("base");
  const run = (options = {}) => spawnSync("bash", ["scripts/run-change-drivers.sh", start],
    {cwd, encoding:"utf8", env:{...process.env, PATH:join(cwd, ".git/bin") + ":" + process.env.PATH, TMPDIR:join(cwd, ".git"), ...options}});
  const skipped = run({SWIMSYNC_UNATTENDED:"1", LIMIT:"1"});
  assert.equal(skipped.status, 3);
  assert.match(skipped.stdout, /SKIPPED.*no drivers executed/);
  assert.equal(run({SWIMSYNC_UNATTENDED:"", LIMIT:"1"}).status, 2);
  assert.match(run({ALL:"1"}).stderr, /full sweep/);
  assert.match(run({EMPTY:"1"}).stdout, /No drivers executed/);
  assert.equal(run({STALE:"1"}).status, 2);
  assert.equal(run({FAIL_DRIVER:"two"}).status, 1);
  const result = run();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /2 driver\(s\) passed/);
  const report = result.stdout.match(/^Report: (.+)$/m)[1];
  assert.equal(readFileSync(report, "utf8"),
    "base\t" + start + "\ntree\t" + git("rev-parse", "HEAD^{tree}") + "\nCoverage gap: missing\none\t3/3\tPASS\ntwo\t3/3\tPASS\nSELECTED PASS\n");
  git("worktree", "add", "--detach", "-q", join(cwd, ".git/sibling"), start);
  assert.match(run().stderr, /another worktree/);
  put("table", "dirty");
  assert.match(run().stderr, /uncommitted/);
} finally {
  rmSync(cwd, {recursive: true, force: true});
}
console.log("Optional driver runner checks passed");
