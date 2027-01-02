import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("./release.mjs", import.meta.url));
test("releases use the verified remote tip and a single atomic tag transaction", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "swimsync-release-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );
  env.GIT_CONFIG_GLOBAL = "/dev/null";
  env.GIT_CONFIG_NOSYSTEM = "1";
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, {
      cwd,
      env,
      encoding: "utf8",
      stdio: "pipe",
    }).trim();
  const git = (...args) => run("git", ...args);
  const preview = (...args) => JSON.parse(run(process.execPath, cli, ...args));
  const publish = (data) => {
    writeFileSync(join(cwd, "proof.json"), JSON.stringify(data));
    return preview("publish", "proof.json");
  };
  const verify = (p) => ({
    ...p,
    summary: "Customer change",
    guides: "Parent profile",
    verified: Object.fromEntries(
      p.surfaces.map((s) => [
        s,
        { sha: p.sha, result: "live", evidence: "checked deployed behaviour" },
      ]),
    ),
  });
  const change = (path, content = path) => {
    mkdirSync(join(cwd, path, ".."), { recursive: true });
    writeFileSync(join(cwd, path), content);
    git("add", path);
    git("commit", "-m", "internal subject");
    git("push", "origin", "main");
  };
  git("init", "-b", "main");
  git("config", "core.hooksPath", ".git/hooks");
  git("config", "user.email", "test@example.test");
  git("config", "user.name", "Test");
  git("init", "--bare", "remote.git");
  git("remote", "add", "origin", join(cwd, "remote.git"));
  change("SwimChapterApp/index.ts".replace("Chapter", "Sync"));
  assert.throws(() => preview(), /baseline/);
  const base = verify(preview("baseline"));
  assert.deepEqual(base.surfaces, ["app"]);
  assert.equal(base.version, "v1.0.0");
  assert.equal(git("ls-remote", "--tags", "origin"), "");
  assert.throws(() => publish({ ...base, verified: {} }), /verification/);
  assert.equal(publish(base).version, "v1.0.0");
  const tags = () => git("ls-remote", "--tags", "origin");
  const initial = tags();
  assert.equal(publish(base).skip, "already released");
  assert.equal(tags(), initial);
  change("docs/guide.md");
  assert.equal(preview().skip, "no product changes");
  change("supabase/functions/generate-invoices/index.ts");
  const old = verify(preview());
  assert.deepEqual(old.surfaces, ["function:generate-invoices"]);
  change("SwimChapterAdmin/page.tsx");
  assert.throws(() => publish(old), /main/);
  assert.equal(preview("major").version, "v2.0.0");
  assert.equal(preview("minor").version, "v1.1.0");
  const next = verify(preview());
  assert.equal(next.version, "v1.0.1");
  assert.equal(next.surfaces.length, 2);
  const invalid = structuredClone(next);
  invalid.verified.admin.result = "superseded";
  assert.throws(() => publish(invalid), /verification/);
  git("--git-dir=remote.git", "config", "receive.advertiseAtomic", "false");
  assert.throws(() => publish(next), /atomic/i);
  assert.equal(tags(), initial);
  git("--git-dir=remote.git", "config", "receive.advertiseAtomic", "true");
  const notes = join(
    cwd,
    ".git",
    "swimsync-releases",
    next.version + "-" + next.sha + ".json",
  );
  const saved = readFileSync(notes, "utf8");
  assert.match(saved, /internal subject/);
  assert.match(saved, /Parent profile/);
  assert.throws(() => publish({ ...next, previous: "0".repeat(40) }), /stale/);
  const hook = join(cwd, ".git/hooks/pre-push");
  writeFileSync(
    hook,
    "#!/bin/sh\ngit --git-dir=remote.git update-ref refs/tags/swimsync-live refs/heads/main\n",
    { mode: 0o700 },
  );
  assert.throws(() => publish(next), /rejected|failed|cannot lock/);
  assert.doesNotMatch(tags(), /v1.0.1/);
  rmSync(hook);
  git(
    "--git-dir=remote.git",
    "update-ref",
    "refs/tags/swimsync-live",
    next.previous,
  );
  publish(next);
  assert.equal(preview("history")[0].summary, "Customer change");
  assert.equal(readFileSync(notes, "utf8"), saved);
  assert.equal(
    git(
      "--git-dir=remote.git",
      "tag",
      "-l",
      "--format=%(contents:subject)",
      "swimsync-live",
    ),
    "v1.0.1",
  );
  assert.equal(git("--git-dir=remote.git", "rev-parse", "v1.0.1^{}"), next.sha);
  change("supabase/migrations/001.sql");
  assert.equal(preview("minor").version, "v1.1.0");
  assert.deepEqual(preview().surfaces, ["database"]);
  const minor = verify(preview("minor"));
  publish(minor);
  change("supabase/functions/_shared/tool.ts");
  change("supabase/functions/_shared/types.ts");
  assert.deepEqual(preview().surfaces, ["function:generate-invoices"]);
  assert.equal(preview().version, "v1.1.1");
  publish(verify(preview("major")));
  assert.equal(preview("history")[0].version, "v2.0.0");
  change(
    "supabase/functions/package-emails/domain/email.ts",
    'import { dateInTimeZone } from "../../generate-invoices/dates.ts";',
  );
  publish(verify(preview()));
  change("supabase/functions/generate-invoices/dates.ts");
  assert.deepEqual(preview().surfaces, [
    "function:generate-invoices",
    "function:package-emails",
  ]);
  const dates = verify(preview());
  delete dates.verified["function:package-emails"];
  assert.throws(() => publish(dates), /verification/);
  publish(verify(preview()));
  change(
    "supabase/config.toml",
    "[functions.public-invoice]\nverify_jwt = false",
  );
  assert.deepEqual(preview().surfaces, ["function:public-invoice"]);
  publish(verify(preview()));
  change(
    "supabase/config.toml",
    "[functions.public-invoice]\nverify_jwt = true",
  );
  assert.deepEqual(preview().surfaces, ["function:public-invoice"]);
  change(
    "supabase/config.toml",
    "[functions.public-invoice]\nverify_jwt = false",
  );
  const datesPath = "supabase/functions/generate-invoices/dates.ts";
  change(datesPath, "temporary");
  change(datesPath);
  assert.equal(preview().skip, "no product changes");
  change("SwimChapterApp/index.ts", "new app");
  await t.test("subdirectory invocation fails closed", () => {
    assert.throws(
      () =>
        execFileSync(process.execPath, [cli], {
          cwd: join(cwd, "SwimChapterApp"),
          env,
          stdio: "pipe",
        }),
      /repository root/,
    );
  });
  assert.deepEqual(preview().surfaces, [
    "app",
    "function:generate-invoices",
    "function:package-emails",
    "function:public-invoice",
  ]);
  const appOnly = verify(preview());
  appOnly.verified = { app: appOnly.verified.app };
  assert.throws(() => publish(appOnly), /verification/);
  const current = git("--git-dir=remote.git", "rev-parse", "swimsync-live");
  git(
    "--git-dir=remote.git",
    "-c",
    "user.useConfigOnly=true",
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.test",
    "tag",
    "-f",
    "-a",
    "swimsync-live",
    "-m",
    "v8.0.0",
    current + "^{}",
  );
  assert.throws(() => preview(), /pointer/);
  git("--git-dir=remote.git", "update-ref", "refs/tags/swimsync-live", current);
  git("--git-dir=remote.git", "update-ref", "-d", "refs/tags/v1.0.1");
  assert.throws(() => preview("history"), /history/);
  git("--git-dir=remote.git", "update-ref", "-d", "refs/tags/v1.0.0");
  assert.throws(() => preview(), /baseline/);
  git("push", "origin", "HEAD:refs/tags/v9.9.9");
  assert.throws(() => preview(), /inconsistent/);
});
