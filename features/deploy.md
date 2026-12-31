# Deploying

## What it is

Four surfaces, four mechanisms: migrations (`supabase db push --remote`), the billing engine and other Edge
Functions (`supabase functions deploy <name>`), and both web apps (a push to `main`, which Vercel builds). Order:
migrations → engine → functions → apps. Records: `docs/DEPLOYMENT.md` §11.

## How to reach it

- The `/deploy` skill — the only route to `main`, `functions deploy` and `db push --remote` (hook-enforced, §7.409).
- `scripts/watch-deploy.sh <sha> --expect <route-url> '<string>'` under Monitor; `scripts/watch-run.sh <id>`.
- Prod reads: `scripts/prod-query-ro.sh "<one statement>"`.

- [Product releases](../docs/RELEASES.md) covers baseline setup, evidence and recovery. `node scripts/release.mjs history` reads verified tags and private notes from this clone.

## How to drive it

- Before any push run `scripts/check-repo-invariants.sh` and apply [release verification](../01_SESSION_WORKFLOW.md#release-and-milestone-verification). The deploy hook checks release authorisation independently of browser diagnostics.
- Hooks: `.claude/hooks/require-deploy-skill.sh`, `.claude/hooks/block-shell-traps.sh` (tests beside each). The deploy hook runs
  `scripts/compare-billing.sh --recheck` before every production command, so each one needs the network.
- The deploy hook reads the command's text and never runs it. It cannot see a push or deploy in a `$(…)` inside a heredoc body or with
  nested double quotes, in a script or `bash -c`, or a whole refspec held in a variable (`git push origin "$REFSPEC"`). It also reads
  `HEAD` as the branch checked out before the command runs, so it misses `git switch main && git push origin HEAD`.
  Type production commands literally and alone.
- The other two hooks share `shell-command-text.pl`. An apostrophe in an ordinary comment (`ls # don't`) can hide a command
  on a later line, and text after a `#` on a heredoc's opening line is not read. Neither is worse than before.

## Gotchas

1. **`db push` applies every pending migration (§7.30).** Renumbering does not hold one back. Ship the compatible
   app first. Commit a contract migration in a separate release. Keep the checked Supabase tree clean through deployment.
2. **Give a contract migration the highest timestamp in its batch (§7.49).** If it is older than a pushed file,
   holding it back makes the CLI demand `--include-all`.
3. **A rollback file that has never run is not a rollback (§7.93).** Apply UP, run the DOWN, diff every touched
   function with `pg_get_functiondef()` byte-identically, re-run the pre-migration test file, re-apply UP.
4. **A dropped function signature breaks the live app from the moment the migration lands (§7.123).** Migrations
   first is right only for backward-compatible changes: keep a signature the deployed app can still call with its OLD
   arguments (a defaulted new parameter), or ship the apps first.
5. **Proving an Edge Function deploy (§7.187).** `functions download` returns type-stripped source since CLI 2.119,
   so a clean `git status` no longer proves anything. Before: `git diff --stat <last deploy sha> HEAD` over the
   function and everything it imports. After: `supabase functions list` shows the version bump, then exercise a
   behaviour only the new code has.
6. **Vercel functions default to `iad1`; ours run in `sin1` by a dashboard-only setting (§7.392).** A re-created
   project loses it. Check: `curl -sI https://admin.swimsync.sg/api/<route> | grep x-vercel-id` reads `sin1::sin1::…`.
7. **`mailer_otp_exp` is one lifetime for every email link (§7.210).** Invites, magic links and password resets share it.
   Change it on prod with `PATCH /v1/projects/{ref}/config/auth`, and change the copy in `inviteEmail.ts` with it.
