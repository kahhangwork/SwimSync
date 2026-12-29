import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./wave.mjs", import.meta.url));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
const scratch = mkdtempSync(join(tmpdir(), "wave-test-"));
const root = join(scratch, "repo");
const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args], {cwd, env: {...env, TMPDIR: scratch}, encoding:"utf8"});
const ok = (cwd, ...args) => {
  const result = run(cwd, ...args);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
};
const git = (cwd, ...args) => execFileSync("git", ["-c","user.name=test","-c","user.email=test","-c","commit.gpgsign=false","-c","core.hooksPath=/dev/null", ...args], {cwd, env, encoding:"utf8"}).trim();
const put = (cwd, path, body) => writeFileSync(join(cwd, path), body);
try {
  mkdirSync(root);
  git(root, "init", "-q");
  put(root, ".gitignore", ".env\n");
  put(root, ".env", "ignored");
  mkdirSync(join(root, "SwimSyncAdmin/app/(admin)/example"), {recursive:true});
  const a = "SwimSyncAdmin/app/(admin)/example/a.ts", b = "SwimSyncAdmin/app/(admin)/example/b.ts";
  put(root, a, "old\n");
  put(root, b, "old\n");
  git(root, "add", ".gitignore", a, b);
  git(root, "commit", "-qm", "start");
  const base = git(root, "rev-parse", "HEAD");
  const left = ok(root, "open", base).dir;
  const right = ok(root, "open", base).dir;
  assert.notEqual(left, right);
  assert.equal(git(left, "remote"), "");
  assert.equal(existsSync(join(left, ".git/swimsync-candidate")), true);
  assert.equal(git(left, "rev-parse", "--show-toplevel"), left);
  for (const file of ["scripts/run-change-drivers.sh", "scripts/db-reset.sh", ".claude/skills/run-ui-playwright/drivers/run-all-drivers.sh"]) {
    const dest = join(scratch, "blocked-" + file.split("/").at(-1));
    mkdirSync(join(dest, "scripts"), {recursive:true});
    git(dest, "init", "-q");
    put(dest, ".git/swimsync-candidate", base);
    const script = fileURLToPath(new URL("../" + file, import.meta.url));
    put(dest, "scripts/probe.sh", readFileSync(script, "utf8"));
    const probe = spawnSync("bash", ["scripts/probe.sh", "--help"], {cwd:dest, env, encoding:"utf8"});
    assert.equal(probe.status, 2);
    assert.match(probe.stderr, /shared stack forbidden/);
  }
  assert.equal(existsSync(join(left, ".env")), false);
  assert.equal(git(root, "worktree", "list").split("\n").length, 1);
  put(left, a, "first\n");
  put(right, b, "second\n");
  git(left, "add", a);
  git(right, "add", b);
  assert.match(run(left, "freeze", base, b).stderr, /ownership/);
  put(left, "other", "foreign");
  assert.match(run(left, "freeze", base, a).stderr, /untracked/);
  rmSync(join(left, "other"));
  git(left, "update-index", "--assume-unchanged", a);
  assert.match(run(left, "freeze", base, a).stderr, /hidden/);
  git(left, "update-index", "--no-assume-unchanged", a);
  const blocked = "SwimSyncAdmin/app/api/delete-admin/route.ts";
  mkdirSync(join(left, "SwimSyncAdmin/app/api/delete-admin"), {recursive:true});
  put(left, blocked, "forbidden");
  git(left, "add", blocked);
  assert.match(run(left, "freeze", base, a, blocked).stderr, /ownership/);
  git(left, "rm", "-q", "-f", blocked);
  const missed = [];
  const mapped = [
    "SwimSyncAdmin/app/(admin)/accounting/page.tsx",
    "SwimSyncApp/app/(coach)/schedule/index.tsx",
    "SwimSyncApp/app/(coach)/week/index.tsx"
  ];
  for (const path of [
    ...mapped,
    "SwimSyncAdmin/app/(admin)/wages/page.tsx",
    "SwimSyncAdmin/app/(admin)/admins/page.tsx",
    "SwimSyncAdmin/app/(admin)/roles/page.tsx",
    "SwimSyncApp/features/paynow/Amount.tsx",
    "SwimSyncApp/app/(auth)/login.tsx",
    "SwimSyncApp/app/(auth)/future-screen.tsx",
    "SwimSyncApp/app/(coach, auth)/future-screen.tsx",
    "SwimSyncApp/app/package/[token].tsx",
    "SwimSyncApp/app/(coach)/classes/[id]/attendance.tsx",
    "SwimSyncApp/app/(coach)/pay/index.tsx",
    "SwimSyncApp/app/(parent)/profile/change-password.tsx",
    "SwimSyncApp/features/login/ui/Form.tsx",
    "SwimSyncApp/features/register/ui/Form.tsx",
    "SwimSyncApp/features/accept-invite/ui/Form.tsx",
    "SwimSyncApp/features/forgot-password/ui/Form.tsx",
    "SwimSyncApp/features/reset-password/ui/Form.tsx",
    "SwimSyncApp/features/join-tenant/ui/Form.tsx",
    "SwimSyncApp/app/(coach)/settings/index.tsx",
    "SwimSyncApp/features/coach-settings/dao/coachSettings.repo.ts",
    "SwimSyncApp/features/profile/dao/profile.auth.ts",
    "SwimSyncApp/features/profile/ui/paymentHistory.tsx",
    "SwimSyncApp/features/parent-attendance/ui/HistoryList.tsx",
    "SwimSyncApp/features/example/ui/login_form.tsx",
    "SwimSyncApp/features/example/ui/PayNowQrCard.tsx",
    "SwimSyncApp/features/signup/ui/Form.tsx",
    "SwimSyncApp/features/profile/ui/LogOut.tsx",
    "SwimSyncAdmin/app/(admin)/classes/dao/classes.rpc.ts",
    "SwimSyncAdmin/app/(admin)/classes/domain/useClassForm.ts",
    "SwimSyncAdmin/app/(admin)/trials/domain/useTrials.ts",
    "SwimSyncAdmin/app/(admin)/trials/ui/TrialPricesSection.tsx",
    "SwimSyncAdmin/app/(admin)/referrals/dao/referrals.rpc.ts",
    "SwimSyncAdmin/app/(admin)/makeups/page.tsx",
    "SwimSyncApp/app/(parent)/home/child/[id].tsx",
    "SwimSyncApp/features/schedule/ui/RoleBadge.tsx",
    "SwimSyncApp/features/authentication/dao/session.ts",
    "SwimSyncAdmin/app/(admin)/holidays/dao/holidays.repo.ts",
    "SwimSyncAdmin/app/(admin)/students/page.tsx",
    "SwimSyncAdmin/app/(admin)/students/domain/useColumns.ts",
    "SwimSyncAdmin/app/(admin)/business/dao/business.rpc.ts",
    "SwimSyncAdmin/app/(admin)/dashboard/dao/dashboard.repo.ts",
    "SwimSyncAdmin/app/(admin)/levels/layout.tsx",
    "SwimSyncApp/features/add-child/dao/addChild.rpc.ts",
    "SwimSyncApp/features/roster/domain/useRemoveStudent.ts",
    "SwimSyncApp/features/roster/dao/roster.rpc.ts",
    "SwimSyncApp/features/contact/dao/contact.repo.ts",
    "SwimSyncAdmin/app/(admin)/assessment/[classId]/dao/assessClass.repo.ts",
    "SwimSyncApp/features/example/ui/OAuth2.tsx",
    "SwimSyncApp/app/(parent)/home/index.tsx",
    "SwimSyncApp/features/registration/domain/useRegistration.ts",
    "SwimSyncApp/features/withdrawal/ui/Confirm.tsx",
    "SwimSyncApp/features/schedule/ui/PassCodeSheet.tsx"
  ]) {
    mkdirSync(join(left, path, ".."), {recursive:true});
    put(left, path, "strict");
    git(left, "add", path);
    const result = run(left, "freeze", base, a, path);
    const expected = mapped.includes(path) ? "protected or unclassified paths" : "protected routes and features";
    if (result.status !== 1 || result.stderr.trim() !== `Use strict verification for ${expected}`) missed.push(path);
    git(left, "rm", "-q", "-f", path);
  }
  assert.deepEqual(missed, []);
  const ordinary = [
    "SwimSyncApp/app/(coach)/schedule/DayHeading.tsx",
    "SwimSyncApp/features/schedule/ui/CoachLayout.tsx",
    "SwimSyncAdmin/app/(admin)/students/ui/TableHeading.tsx"
  ];
  for (const path of ordinary) {
    mkdirSync(join(left, path, ".."), {recursive:true});
    put(left, path, "ordinary");
  }
  git(left, "add", ...ordinary);
  ok(left, "freeze", base, a, ...ordinary);
  git(left, "rm", "-q", "-f", ...ordinary);
  const one = ok(left, "freeze", base, a);
  const two = ok(right, "freeze", base, b);
  put(right, b, "drift");
  assert.match(run(right, "freeze", base, b).stderr, /unstaged/);
  put(right, b, "second\n");
  assert.equal(ok(right, "freeze", base, b).digest, two.digest);
  git(root, "apply", "--index", one.patch);
  assert.equal(ok(root, "freeze", base, a).digest, one.digest);
  assert.match(run(root, "open", base).stderr, /dirty/);
  git(root, "commit", "-qm", "first");
  const next = git(root, "rev-parse", "HEAD");
  assert.match(run(root, "open", base).stderr, /HEAD/);
  git(root, "apply", "--index", two.patch);
  assert.match(run(root, "freeze", base, b).stderr, /HEAD/);
  assert.equal(ok(root, "freeze", next, b).digest, two.digest);
  put(root, b, "different\n");
  git(root, "add", b);
  assert.notEqual(ok(root, "freeze", next, b).digest, two.digest);
  const log = join(scratch, "metrics");
  mkdirSync(log);
  ok(root, "event", log, "start");
  assert.equal(ok(root, "summary", log).reportedTokens, null);
  ok(root, "event", log, "review", "230");
  ok(root, "event", log, "review");
  const summary = ok(root, "summary", log);
  assert.equal(summary.counts.review, 2);
  assert.equal(summary.reportedTokens, 230);
  assert.equal(summary.tokenSamples, 1);
  assert.ok(summary.elapsedMs >= 0);
  assert.notEqual(run(root, "event", log, "start").status, 0);
  assert.notEqual(run(root, "event", log, "review", "-1").status, 0);
  console.log("Wave isolation, transfer, drift and metrics passed");
} finally {
  rmSync(scratch, {recursive:true, force:true});
}
