# Deploying

## What it is

Four surfaces, four mechanisms: migrations (`supabase db push --remote`), the billing engine and other Edge
Functions (`supabase functions deploy <name>`), and the three sites (a push to `main`, which the web host builds). Order:
migrations → engine → functions → apps. Records: `docs/DEPLOYMENT.md` §11.

## How to reach it

- The `/deploy` skill — the only route to `main`, `functions deploy` and `db push --remote` (hook-enforced, §7.409).
- `scripts/watch-deploy.sh <sha> --expect <route-url> '<string>'` under Monitor, for the app, admin and guides; `scripts/watch-run.sh <id>`.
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

## The two web hosts

Each site answers on two addresses since 2 January 2027: `app.`, `admin.` and `docs.swimchapter.com`, and the old `swimsync.sg` ones. The sites forward old visits themselves
(`entry.js`, `middleware.ts`, `src/moved.mjs`), so going back to an earlier version undoes the forwarding too. Payment, invitation and password links stay on the old address.

One codebase builds for either host. Each build writes its commit to `/build.txt`, and the watcher reads that, so it works on both.

| Site | Folder | Cloudflare build | Cloudflare deploy |
|---|---|---|---|
| App | `SwimChapterApp` | `npm run build` | `bash ../scripts/cloudflare-release.sh` |
| Admin | `SwimChapterAdmin` | `npx opennextjs-cloudflare build` | `npx opennextjs-cloudflare deploy` |
| Guides | `SwimChapterDocs` | `npm run build` | `npx wrangler@4.177.0 deploy` |

Each site's build folder is a Cloudflare setting, not a file here: the Worker → Settings → Build → Root directory. It must name the same folder as the commit being
released, so a release that moves a folder changes all three just before the push. A wrong one fails the build and leaves the old site live.

The Worker names, the `swimsync-live` tag and the test database kept their old names after the rename. Nobody outside sees them.

The app's deploy command uploads the new version, waits 60 seconds, then switches visitors to it. On 1 January the page switched before its main script was ready, so visitors
got a blank app. If the upload fails, the old version stays.
**Rolling the app back? Cancel any build still running first**, or its switch undoes the rollback a minute later. `scripts/watch-deploy.sh` also downloads each page's scripts before it says `DEPLOY`.

- Cloudflare builds from `main` only, with preview builds off and `NODE_VERSION` 24. Build variables: the `NEXT_PUBLIC_*` and `EXPO_PUBLIC_*`
  names. Admin runtime secrets: the list in `SwimChapterAdmin/wrangler.jsonc`.
- **Never deploy the live sites from a Mac.** The admin build packs `.env.local` into the bundle. The deploy hook refuses it. The user can roll back on the Cloudflare dashboard, or with a leading `!`.
- The admin's secrets go in the Worker's Settings > Runtime variables and secrets. The Build section is a separate list that the running site cannot read.
- Cloudflare sends no `User-Agent` on a server `fetch`. GitHub and Resend refuse a request without one, so calls to them set it.
- Logs stay off (`observability`). Anything that records web addresses would record payment links.
- `/_headers` sets the caching and security headers for files. `next.config.ts` sets them for admin pages.

### After the switch: going back to Vercel

Releases go to Cloudflare only and Vercel stays frozen on an old version, so release to it BEFORE moving any address.

1. A bad release on a healthy Cloudflare needs a Cloudflare rollback, not this.
2. Commit `"main": true` in the three `vercel.json` files and ship it with `/deploy`. Both hosts then build the same commit.
3. Confirm it: `scripts/watch-deploy.sh <sha> --sites <app> <admin> <guides>` with the three Vercel addresses.
4. Ask the user, then point the addresses at Vercel. Check sign-in, one invoice link and the admin billing page.
5. Once Cloudflare works again, move the addresses back and set `"main": false` again.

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
6. **The live host is Cloudflare since 1 January 2027.** Vercel no longer builds from `main` and stays on v1.5.9.
   An address needs its Worker route before its DNS record is proxied. A proxied address without a route breaks.
7. **Vercel functions default to `iad1`; ours run in `sin1` by a dashboard-only setting (§7.392).** A re-created
   project loses it. Check: `curl -sI https://admin.swimchapter.com/api/<route> | grep x-vercel-id` reads `sin1::sin1::…`.
8. **`mailer_otp_exp` is one lifetime for every email link (§7.210).** Invites, magic links and password resets share it.
   Change it on prod with `PATCH /v1/projects/{ref}/config/auth`, and change the copy in `inviteEmail.ts` with it.
9. **Never roll an app back past v1.5.11 on its own.** Older code asks for `tenants.paynow_qr_url` on every Pay screen, and v1.5.12 dropped it.
   Run `supabase/rollback/20270102000100_drop_paynow_picture_column_DOWN.sql` first. The same goes for the frozen Vercel version.
