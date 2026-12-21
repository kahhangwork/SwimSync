import assert from "node:assert/strict";
import { checkCoverage, unionOf } from "./check-batch-drivers.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const slices = Array.from({length: 5}, (_, i) => ["geometry", "table-" + i]);
const selected = [...new Set(slices.flat()), "nightly-red"];
const receipt = ["base\tstart", "nightly\t42", ...selected.map(name => name + "\t6/6\tPASS"), "COMPLETE"].join("\n");
const check = (record, names = selected) => checkCoverage(slices, names, record, "start", "42");
assert.deepEqual(unionOf([...slices, ["prior-red", "geometry"]], selected).extra, ["prior-red"]);
assert.throws(() => unionOf([Array.from({length:16}, (_,i) => "driver-" + i)], []), /cap/);
assert.equal(unionOf([Array.from({length:15}, (_,i) => "driver-" + i)], []).all.length, 15);
assert.equal(check(receipt), 7);
assert.throws(() => check(receipt.replace("42", "43")), /nightly/);
assert.throws(() => check(receipt, selected.slice(1)), /geometry/);
assert.throws(() => check(receipt.replace("nightly-red", "other")), /nightly-red/);
assert.throws(() => check(receipt.replace("start", "old")), /base/);
assert.throws(() => check(receipt.replace("COMPLETE", "")), /COMPLETE/);
assert.throws(() => check(receipt.replace("nightly", "offline")), /offline/);
assert.throws(() => check(receipt.replace("nightly", "over-cap")), /over-cap/);
assert.throws(() => check(receipt.replace("PASS", "FAIL")), /geometry/);

for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"]) delete process.env[key];
const cwd = mkdtempSync(join(tmpdir(), "batch-test-"));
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
  put("scripts/drivers-for-change.sh", `#!/bin/sh
if [ "$1" = --commit ]; then
  git show -s --format=%s "$2"
else
  echo 42 > "$NIGHTLY_OUT"
  printf 'one\\ntwo\\n'
fi
`);
  const drivers = ".claude/skills/run-ui-playwright/drivers";
  mkdirSync(join(cwd, drivers), {recursive:true});
  mkdirSync(join(cwd, "scripts/lib"));
  mkdirSync(join(cwd, ".git/bin"));
  for (const file of ["run-change-drivers.sh", "check-batch-drivers.mjs"]) {
    copyFileSync(fileURLToPath(new URL("./" + file, import.meta.url)), join(cwd, "scripts", file));
  }
  for (const name of ["one", "two", "prior-red"]) put(drivers + "/verify-" + name + ".mjs", "");
  put(".git/bin/lsof", '#!/bin/sh\nif [ "$1" = -a ]; then echo "n$PWD/app"; else echo 1; fi\n');
  put("scripts/lib/bundle-proof.mjs", "if (process.env.STALE) process.exit(1);");
  put(drivers + "/run-all-drivers.sh", '#!/bin/sh\ntest "$1" = --only && test "$2" != "$FAIL_DRIVER"\n');
  put(drivers + "/check-driver-floors.sh", "#!/bin/sh\necho 3/3\n");
  put(drivers + "/driver-check-floors.tsv", "");
  git("add", drivers);
  put("table", "initial");
  const start = commit("base");
  const retained = join(cwd, ".git", "retained");
  mkdirSync(retained);
  const save = (sha, names) => put(".git/retained/" + sha, names);
  const run = (mode, base = start) => spawnSync(process.execPath, [fileURLToPath(new URL("./check-batch-drivers.mjs", import.meta.url)), base, mode, retained], {cwd, encoding:"utf8"});
  put("table", "1");
  const one = commit("one");
  assert.match(run("preview").stderr, /singletons/);
  put("table", "2");
  const two = commit("two");
  assert.match(run("preview").stderr, /Missing retained/);
  save(one, "one\nprior-red\n");
  save(two, "two\n");
  assert.match(run("preview").stderr, /Selection dropped prior-red/);
  assert.deepEqual(JSON.parse(run("union").stdout).extra, ["prior-red"]);
  assert.notEqual(run("check").status, 0);
  save(one, "one\n");
  assert.equal(run("preview").status, 0);
  assert.match(run("check").stderr, /Missing tree record/);
  mkdirSync(join(cwd, ".git/swimsync-drivers"));
  put(".git/swimsync-drivers/" + git("rev-parse", "HEAD^{tree}"), "base\t" + start + "\nnightly\t42\none\t1/1\tPASS\ntwo\t1/1\tPASS\nCOMPLETE\n");
  assert.equal(run("check").status, 0);
  save(one, "one\nprior-red\n");
  assert.match(run("check").stderr, /Missing passes for prior-red/);
  const batch = (options = {}) => spawnSync("bash", ["scripts/run-change-drivers.sh", "--batch-picks=" + retained, start],
    {cwd, encoding:"utf8", env:{...process.env, PATH:join(cwd, ".git/bin") + ":" + process.env.PATH, TMPDIR:join(cwd, ".git"), ...options}});
  assert.equal(batch({STALE:"1"}).status, 2);
  assert.equal(batch({FAIL_DRIVER:"prior-red"}).status, 1);
  assert.match(run("check").stderr, /Missing tree record/);
  const integrated = batch();
  assert.equal(integrated.status, 0, integrated.stderr);
  assert.equal(run("check").status, 0);
  save(one, "one\n");
  put("table", "3");
  assert.match(run("preview").stderr, /dirty/);
  save(commit("three"), "three\n");
  assert.match(run("preview").stderr, /Selection dropped three/);
  mkdirSync(join(cwd, "supabase"));
  put("supabase/seed.sql", "");
  git("add", "supabase/seed.sql");
  const backend = commit("backend");
  assert.match(run("preview").stderr, /backend/);
  put("table", "next");
  commit("next");
  put("scripts/change.mjs", "");
  commit("guard");
  assert.match(run("preview", backend).stderr, /verification infrastructure/);
  put("table", "4");
  commit("four\n\nDrivers: one");
  assert.match(run("preview").stderr, /trailers/);
} finally {
  rmSync(cwd, {recursive: true, force: true});
}
console.log("Batch coverage and CLI checks passed");
