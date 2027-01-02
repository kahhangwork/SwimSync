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
  mkdirSync(join(root, "SwimChapterAdmin/app/(admin)/example"), {recursive:true});
  const a = "SwimChapterAdmin/app/(admin)/example/a.ts", b = "SwimChapterAdmin/app/(admin)/example/b.ts";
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
  const blocked = "SwimChapterAdmin/app/api/delete-admin/route.ts";
  mkdirSync(join(left, "SwimChapterAdmin/app/api/delete-admin"), {recursive:true});
  put(left, blocked, "forbidden");
  git(left, "add", blocked);
  assert.match(run(left, "freeze", base, a, blocked).stderr, /ownership/);
  git(left, "rm", "-q", "-f", blocked);
  const missed = [];
  const mapped = [
    "SwimChapterAdmin/app/(admin)/accounting/page.tsx",
    "SwimChapterApp/app/(coach)/schedule/index.tsx",
    "SwimChapterApp/app/(coach)/week/index.tsx"
  ];
  for (const path of [
    ...mapped,
    "SwimChapterAdmin/app/(admin)/wages/page.tsx",
    "SwimChapterAdmin/app/(admin)/admins/page.tsx",
    "SwimChapterAdmin/app/(admin)/roles/page.tsx",
    "SwimChapterApp/features/paynow/Amount.tsx",
    "SwimChapterApp/app/(auth)/login.tsx",
    "SwimChapterApp/app/(auth)/future-screen.tsx",
    "SwimChapterApp/app/(coach, auth)/future-screen.tsx",
    "SwimChapterApp/app/package/[token].tsx",
    "SwimChapterApp/app/(coach)/classes/[id]/attendance.tsx",
    "SwimChapterApp/app/(coach)/pay/index.tsx",
    "SwimChapterApp/app/(parent)/profile/change-password.tsx",
    "SwimChapterApp/features/login/ui/Form.tsx",
    "SwimChapterApp/features/register/ui/Form.tsx",
    "SwimChapterApp/features/accept-invite/ui/Form.tsx",
    "SwimChapterApp/features/forgot-password/ui/Form.tsx",
    "SwimChapterApp/features/reset-password/ui/Form.tsx",
    "SwimChapterApp/features/join-tenant/ui/Form.tsx",
    "SwimChapterApp/app/(coach)/settings/index.tsx",
    "SwimChapterApp/features/coach-settings/dao/coachSettings.repo.ts",
    "SwimChapterApp/features/profile/dao/profile.auth.ts",
    "SwimChapterApp/features/profile/ui/paymentHistory.tsx",
    "SwimChapterApp/features/parent-attendance/ui/HistoryList.tsx",
    "SwimChapterApp/features/example/ui/login_form.tsx",
    "SwimChapterApp/features/example/ui/PayNowQrCard.tsx",
    "SwimChapterApp/features/signup/ui/Form.tsx",
    "SwimChapterApp/features/profile/ui/LogOut.tsx",
    "SwimChapterAdmin/app/(admin)/classes/dao/classes.rpc.ts",
    "SwimChapterAdmin/app/(admin)/classes/domain/useClassForm.ts",
    "SwimChapterAdmin/app/(admin)/trials/domain/useTrials.ts",
    "SwimChapterAdmin/app/(admin)/trials/ui/TrialPricesSection.tsx",
    "SwimChapterAdmin/app/(admin)/referrals/dao/referrals.rpc.ts",
    "SwimChapterAdmin/app/(admin)/makeups/page.tsx",
    "SwimChapterApp/app/(parent)/home/child/[id].tsx",
    "SwimChapterApp/features/schedule/ui/RoleBadge.tsx",
    "SwimChapterApp/features/authentication/dao/session.ts",
    "SwimChapterAdmin/app/(admin)/holidays/dao/holidays.repo.ts",
    "SwimChapterAdmin/app/(admin)/students/page.tsx",
    "SwimChapterAdmin/app/(admin)/students/domain/useColumns.ts",
    "SwimChapterAdmin/app/(admin)/business/dao/business.rpc.ts",
    "SwimChapterAdmin/app/(admin)/dashboard/dao/dashboard.repo.ts",
    "SwimChapterAdmin/app/(admin)/levels/layout.tsx",
    "SwimChapterApp/features/add-child/dao/addChild.rpc.ts",
    "SwimChapterApp/features/roster/domain/useRemoveStudent.ts",
    "SwimChapterApp/features/roster/dao/roster.rpc.ts",
    "SwimChapterApp/features/contact/dao/contact.repo.ts",
    "SwimChapterAdmin/app/(admin)/assessment/[classId]/dao/assessClass.repo.ts",
    "SwimChapterApp/features/example/ui/OAuth2.tsx",
    "SwimChapterApp/app/(parent)/home/index.tsx",
    "SwimChapterApp/features/registration/domain/useRegistration.ts",
    "SwimChapterApp/features/withdrawal/ui/Confirm.tsx",
    "SwimChapterApp/features/schedule/ui/PassCodeSheet.tsx"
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
    "SwimChapterApp/app/(coach)/schedule/DayHeading.tsx",
    "SwimChapterApp/features/schedule/ui/CoachLayout.tsx",
    "SwimChapterAdmin/app/(admin)/students/ui/TableHeading.tsx"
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
