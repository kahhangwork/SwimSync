# Supabase CLI v2.119.0 → v3.6.0, plus the email-function CORS fix

_Drafted 2026-12-11; hardened by /plan-review 2026-12-11. Branch: `chore/supabase-cli-3`. No migration, no schema change._

## Why

- CI pins the CLI at 2.119.0 (`ci.yml:125`, `ui-drivers.yml:57`). The Wave 8 rule: the pin moves only deliberately,
  together with a regen of the generated types. v3.6.0 is current (2026-12-10).
- v3 changes defaults that our runbooks rely on. Sources read 2026-12-11: release notes v3.0.0–v3.6.0, and the
  migration guide `supabase.com/docs/guides/local-development/cli/migrating-to-v3`.

## Decisions (user, 2026-12-11) — final, do not reopen

| # | Decision |
|---|---|
| D1 | Install 2.122 on the laptop only to collect deprecation warnings, then 3.6.0. CI moves 2.119.0 → 3.6.0 once. |
| D2 | Fix CORS on `credit-note-emails` and `package-emails` in this change, and deploy both. |
| D3 | The deploy skill passes `--yes` (the skill and the user's chat approval are the gate). |
| D4 | Update the live runbooks only. Old plan files and session logs stay as history. |
| D5 | Verify with pgTAP, Deno ×2, both typechecks, fixture roundtrip, single drivers. The nightly runs only if the user asks. |

## Facts established (2026-12-11)

- **F1 — v3 targets the local stack by default.** Our deploy skill runs a bare `supabase db push`
  (`.claude/skills/deploy/SKILL.md:135`). On v3 that migrates the LOCAL database and leaves prod unmigrated.
  `--linked` still works, with a warning. `--local` does nothing.
- **F2 — v3 asks before changing prod, and the default answer is No.** A non-TTY shell (Claude, `!`) cannot answer.
  `db query` is exempt only with `--read-only`. `scripts/prod-query-ro.sh:30` runs `db query --linked` without it.
- **F3 — Only 2 executable call sites change.** They are `scripts/prod-query-ro.sh:30` and `scripts/lib/db-types.sh:90`
  (`gen types typescript --local`). CI and the drivers call no hosted command. `status -o env` output is unchanged,
  and v3's new `Target:` line goes to stderr. _(Review note: F3 covers scripts only. Live RUNBOOK commands also
  run against prod: `INVOICE_RUNBOOK.md:189,211-213` (`secrets set/unset/list`), `CLAUDE.md` / deploy skill
  (`functions list`), `DEPLOYMENT.md` §11. Their v3 target is verified in Stage 2b, not assumed.)_
- **F4 — Unaffected:**
  - Postgres 17 (13 and 14 were dropped).
  - `project_id = "SwimSync"` is set, so container and volume names stay stable.
  - No `[inbucket]`, no `import_map.json`, no linkedin/slack providers.
  - No `db diff` (the new pg-delta default is irrelevant) and no `config push` (the SMS-confirmation semantics are irrelevant).
- **F5 — CORS is already broken on prod.** A preflight `OPTIONS` to `credit-note-emails` and `package-emails`
  returns **400 with no CORS headers** (probed 2026-12-11). Neither function handles `OPTIONS`: `req.json()` fails
  and the function answers "bad request".
  - **Browser callers:**
    - admin Credit Notes (resend; `useResend.ts` shows the outcome inline)
    - admin Packages (confirmed / offered / referral_reward)
    - admin lesson detail, the attendance save (`lessonDetail.save.ts:46`)
    - coach app, credit notes after attendance (`lib/creditNoteEmail.ts`, awaited up to 3 s before navigating)
    - parent app, requested
  - All are web pages, and every fire-and-forget caller swallows the failure.
  - The v2 local gateway answered preflight itself with `Allow-Origin: *` (GOTCHAS §7.264), which is why nothing
    ever failed locally. v3.1 removed that, so local now behaves like prod. This also applies to `public-invoice` /
    `public-package`, whose own origin list allows only `:8081` locally.
- **F6 — Turning emails on reaches no real customer today.** Prod has 0 credit notes and 2 packages, both in
  Little Orcas (a test tenant owned by others; never bill or act on it).
- **F7 (review) — what supabase-js sends.** The apps' supabase-js 2.98.0 publishes its canonical header list in
  `node_modules/@supabase/supabase-js/dist/cors.mjs`: `authorization, x-client-info, apikey, content-type`. It
  equals the plan's list.
- **F8 (review) — CI cannot be pre-validated.** CI runs only on push or PR to `main`. The first 3.6.0 CI run happens
  after the Vercel rebuild. Dispatching `ui-drivers.yml` is forbidden without the user's yes.
- **F9 (review) — how the drivers see these functions.**
  - `verify-coach-marking` counts the `credit-note-emails` POST requests the app *makes*. It does not count the
    responses, so it cannot prove CORS works.
  - `verify-money-admin` asserts 0 calls (never presses Resend).
  - No driver is dedicated to Credit Notes.
  - `--only` takes the name without `verify-` and `.mjs` (`run-all-drivers.sh:348`).

## Steps

### Stage 0 — Branch (2 min)
1. `git checkout main && git pull && git checkout -b chore/supabase-cli-3`.
   - ⚠ RISK 7 MITIGATION: `git worktree list` shows exactly one line (the root checkout). Anything else is a blocker:
     Stage 1 runs `db reset` on the shared DB. Do NOT continue with a sibling worktree alive.

### Stage 1 — Collect v2.122 warnings, laptop only (20 min)
2. Download the v2.122.0 darwin-arm64 binary from GitHub releases into the scratchpad. Run it as `./supabase`,
   without touching Homebrew.
   - ⚠ RISK 8 MITIGATION (step): also download the **2.119.0** darwin-arm64 release binary to a durable path outside
     the repo, e.g. `~/.local/supabase-2.119.0/supabase` (the scratchpad can be cleared). Assertion:
     `~/.local/supabase-2.119.0/supabase --version` prints `2.119.0`. This binary is the laptop rollback, not
     `supabase/tap/supabase@2`.
   - ⚠ RISK 6/7 MITIGATION (baseline, on the current PATH 2.119.0, before anything changes):
     - Record in WORK NOTES: the `supabase test db` total, the `generate-invoices/test.sh` passed count,
       `supabase functions list` (prod names and versions), and `supabase migration list --linked` (remote column).
     - Save `supabase status -o env 2>/dev/null` to `<scratchpad>/status-v2.env`.
     - These are the before-numbers for every "same after" assertion below.
3. With the 2.122 binary, run against the local stack: `start`, `status -o env`, `db reset`, `test db`,
   `gen types typescript --local --schema public`, `functions serve` (start, then stop), `migration list --linked`.
   Against prod, read-only, run one query through the real script:
   `PATH="<scratchpad>:$PATH" scripts/prod-query-ro.sh "select 1"`. Record every warning in WORK NOTES below.
   - ⚠ RISK 6 PROHIBITION: in Stage 1, `gen types` writes to the scratchpad only. Do NOT overwrite any
     `database.types.ts`, and do NOT run `scripts/gen-db-types.sh` with 2.122.
   - ⚠ RISK 5 PROHIBITION: do NOT hand-type a prod SQL string with `./supabase db query`. Prod SQL goes only through
     `scripts/prod-query-ro.sh`, so its `;` guard applies.
4. Any warning not already covered by F1–F4 becomes a step in Stage 3.

### Stage 2 — Install v3.6.0 locally (15 min)
5. `supabase stop` (keeps data; `project_id` is set, so the volume name is stable).
   - ⚠ RISK 7 PROHIBITION: never `supabase stop --no-backup`. If v3 refuses the volume, stop and report; do not delete
     the volume to get past it.
6. `brew upgrade supabase`, then confirm `supabase --version` = 3.6.0.
   - ⚠ RISK 6 ASSERTION: `supabase --version 2>/dev/null | tr -d '[:space:]'` prints exactly `3.6.0` (that is how
     `db_types_local_cli` reads it). If brew installs another 3.x, use the 3.6.0 release binary instead. The laptop
     version must equal the CI pin character for character.
7. `supabase start`. Expect new images. The volume is PG17, so it is accepted.
   - ⚠ RISK 6 ASSERTION: save `supabase status -o env 2>/dev/null` to `<scratchpad>/status-v3.env`, then compare
     against `status-v2.env`:
     - the set of KEY names is identical
     - the `API_URL`, `ANON_KEY` and `SERVICE_ROLE_KEY` values are identical
     - `ANON_KEY` starts with `eyJ`
     - Any difference is a blocker. `test.sh` evals this output, `ui-drivers.yml:72` greps it, 4 drivers regex it,
       and the apps' `.env.local` hold these keys.
   - ⚠ RISK 6 ASSERTION: `supabase status -o env 2>/dev/null` contains no `Target:` line on stdout.

### Stage 2b — Prove where every hosted command points on v3 (10 min) — ⚠ RISK 1 MITIGATION
7a. On v3, run each **read-only** hosted command from the live runbooks, with and without a target flag. Record
    stderr's `Target:` line in a WORK NOTES table (command → target shown):
    - `supabase migration list` / `migration list --remote`
    - `supabase functions list` / `functions list --remote` (if the flag exists)
    - `supabase secrets list` / `secrets list --remote` (if the flag exists)
    - `supabase db dump --remote --schema public -f <scratchpad>/d.sql` (compare against the bare form only if bare
      is read-only)
7b. ASSERTION: each `--remote` form shows the prod project ref. Its output matches the Stage 1 baseline: same
    function versions, remote migration column filled.
7c. Any command whose bare form shows LOCAL is added to the Stage 3 / Stage 8 rewrite list, wherever it appears in a
    live runbook. That includes `INVOICE_RUNBOOK.md` `secrets set/unset/list` and CLAUDE.md "Confirm with
    `supabase functions list`".
    - PROHIBITION: do NOT run `secrets set`, `secrets unset`, `db push` or `functions deploy` to "test" a target.
      Only the read-only forms above.
    - ⚠ RISK 1 PROHIBITION: from here on, no command that touches prod is ever run or written down without an
      explicit target flag. Command success is not proof; the `Target:` line is.

### Stage 3 — Fix the call sites (20 min)
8. `scripts/prod-query-ro.sh:30`: change `db query --linked` to `db query --read-only` with `--remote` LAST (the
   guide puts `--remote` after any argument). Keep `SET TRANSACTION READ ONLY` as a second guard. Prove it with one
   read-only prod query.
   - ⚠ RISK 5 PROHIBITION: do NOT remove `SET TRANSACTION READ ONLY` or the `;` check to make the script work. If v3
     rejects the 2-statement string (e.g. `cannot insert multiple commands into a prepared statement`, §7.404), stop
     and re-plan.
   - ⚠ RISK 5 ASSERTION (same answers): run these bare, each as its own command. Save the Stage 1 outputs (old
     script) and compare.
     - `scripts/prod-query-ro.sh "select count(*) from parent_packages"` = **2**, same as Stage 1.
     - `scripts/prod-query-ro.sh "select count(*) from credit_notes"` = **0**, same as Stage 1.
     - `scripts/prod-query-ro.sh "select current_user, current_setting('transaction_read_only')"`: record the user
       (a different role from Stage 1 means RLS may undercount; then compare one RLS-protected count against the
       dashboard before trusting the script). `transaction_read_only` must be `on`.
   - ⚠ RISK 5 ASSERTION (a write is refused, with a harmless probe only):
     `scripts/prod-query-ro.sh "create temp table _ro_probe (x int)"` fails with a read-only error (25006 or the
     `--read-only` refusal). This is the same probe as the 2026-10-05 proof.
   - PROHIBITION: never test the write guard with INSERT/UPDATE/DELETE or DDL on a real table.
   - ASSERTION: the script runs bare and unattended (no prompt, exit 0) from Claude's non-TTY Bash.
9. `scripts/lib/db-types.sh:90`: drop `--local` (now the default, and a no-op that warns). Update the comment on
   line 4, and the generated header text at lines 85-86, which quote `--local`.
10. `.claude/skills/deploy/SKILL.md`:
    - `supabase db push` becomes `supabase db push --yes --remote`
    - `functions deploy <name>` gets `--yes`
    - `migration list --linked` becomes `migration list --remote` (all occurrences: lines 20, 66, 136, 169, 248)
    - `db dump --linked` becomes `db dump --remote`
    - `functions list` gets the target flag Stage 2b proved is needed
    Add a v3 note: a bare `db push` hits LOCAL.
    - ⚠ RISK 2 MITIGATION (step): put `supabase db push --remote --dry-run` immediately before the real push. Its
      listed migrations must equal the branch's new migration files, or do not push.
    - ⚠ RISK 2 PROHIBITIONS, written into the skill beside the commands:
      - `functions deploy` never runs without an explicit function name. A nameless deploy deploys EVERY function,
        the billing engine included.
      - `--yes` never appears on `db reset`, `migration repair` or `secrets`.
      - No `db reset` with `--remote`/`--linked`/`--db-url` anywhere in the skill.
      - `--yes` is used only after the user approved THIS deploy in chat, in this session.
      - Deploy only from a clean tree: `git status --short supabase/` is empty.
    - ⚠ RISK 2 PROHIBITION: do NOT add any permission allow rule that matches `--yes`, `db push`, `functions deploy`
      or `secrets` (to `.claude/settings.json` or settings.local). Propose to the user, but do not edit: their
      `settings.local.json` rule `Bash(supabase db query --linked:*)` auto-allows arbitrary prod SQL that skips the
      read-only wrapper; they may want to remove it.
    - ⚠ RISK 1/2 ASSERTION (structural check, run on the edited files):
      ```
      grep -nE 'supabase (db push|migration list|db dump|db query|functions list|secrets (set|unset|list))' .claude/skills/deploy/SKILL.md INVOICE_RUNBOOK.md LOCAL_DEV_GUIDE.md CLAUDE.md
      ```
      Every hit carries `--remote` (or `--read-only`/`--local` as intended), or Stage 2b proved its bare form targets
      prod. Zero exceptions. The same grep for `--yes` lists only `db push --yes --remote` and
      `functions deploy <name> --yes`.
10a. ⚠ RISK 1 MITIGATION (step): any LIVE runbook command whose target changed under v3 (Stage 2b) is fixed **in
     commit (a)**, not deferred to Stage 8. In particular `INVOICE_RUNBOOK.md:189,211-213`, if `secrets` is now local
     by default. The laptop is already v3, so a stale runbook is wrong from this moment.

### Stage 4 — Generated types and the CI pin (15 min)
11. `scripts/gen-db-types.sh`, then `scripts/check-db-types.sh`.
    - ⚠ RISK 6 ASSERTION: the diff covers all THREE `DB_TYPES_TARGETS`: `SwimSyncApp/lib/database.types.ts`,
      `SwimSyncAdmin/lib/database.types.ts`, `supabase/functions/_shared/database.types.ts` (not "both apps"). The 3
      files are byte-identical.
    - A diff is expected only if v3 typegen changed its formatting. Read it: format only, no change in type meaning.
      PROHIBITION: if any type's meaning changes (nullability, a new or missing member, a widened union), stop and
      report. Do NOT patch `database.overrides.ts` to absorb it in this change.
    - Note: `check-db-types.sh` refuses until step 12 lands (pin 2.119.0 ≠ local 3.6.0). Do step 12 first, then 11.
12. `ci.yml:125` and `ui-drivers.yml:57`: change `version: 2.119.0` to `3.6.0`.
    - ⚠ RISK 6 ASSERTION (no pre-merge CI exists, F8):
      `gh release view v3.6.0 --repo supabase/cli --json assets -q '.assets[].name'` lists a `linux_amd64` archive.
      Compare the name with the one setup-cli@v3 downloads; it must be that name, or CI goes red on `main` after
      deploy.
    - ⚠ RISK 6 ASSERTION: `scripts/check-db-types.sh` exits 0 locally AFTER the pin edit and the regen. This is the
      only pre-push run of G5.

### Stage 5 — CORS fix (40 min)
12a. ⚠ RISK 3/4 MITIGATION ("before" evidence, on UNFIXED code, v3 stack): start
     `supabase functions serve --env-file supabase/functions/.env --no-verify-jwt` exactly as in CLAUDE.md.
     - ASSERTION: it starts with no "unknown flag" error. `ui-drivers.yml:104,150` depend on that flag.
     - Run the F5 preflight locally:
       ```
       curl -si -X OPTIONS http://127.0.0.1:54321/functions/v1/credit-note-emails -H 'Origin: http://localhost:3000' -H 'Access-Control-Request-Method: POST' -H 'Access-Control-Request-Headers: authorization,content-type,apikey,x-client-info'
       ```
       Then the same for `package-emails`. Record both responses in WORK NOTES.
     - Expected: 400 and no `Access-Control-Allow-Origin`, the same as prod.
     - If v3 instead answers 2xx with `Allow-Origin: *`, the local gateway still masks CORS. F5's v3.1 claim is then
       wrong for local: record it, and treat the Stage 7 prod probes as the only proof.
     - This is the `git stash`-free "before" check. The hook blocks stash, so it is run first, not reconstructed
       later.
13. Add `supabase/functions/_shared/cors.ts`:
    - allowed origins:
      - exactly `https://admin.swimsync.sg`, `https://swimsync.sg`, `https://www.swimsync.sg`
      - plus loopback on any port: protocol `http:`, hostname `localhost` or `127.0.0.1`
    - allowed methods: `POST, OPTIONS`
    - allowed headers: `authorization, apikey, content-type, x-client-info` (supabase-js `functions.invoke` sends
      these; F7)
    - `Vary: Origin`
    - ⚠ RISK 4 MITIGATION (structural): match by `new URL(origin)` and compare exact `protocol` + `host` (for prod)
      or `protocol` + `hostname` (for loopback). PROHIBITION: no `startsWith`/`includes`/regex-prefix match on the
      raw string. Any port is allowed for loopback because 3001 (Next fallback), 3100 and 8082 (worktrees) are real
      dev origins. A fixed port list makes the email calls fail silently in those runs.
    - ⚠ RISK 4 MITIGATION (structural, replaces "add the headers to every respond"): export `withCors(handler)`. It
      answers `OPTIONS` itself with `new Response(null, { status: 204, headers })` without calling the handler, and
      merges the CORS headers into WHATEVER Response the handler returns. Each function's `index.ts` becomes
      `Deno.serve(withCors(async (req) => { …unchanged… }))`, so no response path can miss the headers. This follows
      the RISK 10 lesson in `credit-note-emails/index.ts`: logic in the `index.ts` closure is untestable.
    - PROHIBITION: a 204 is never given a body. Deno throws on it.
    - PROHIBITION: `withCors` never refuses a request because of its Origin (no 403). An unknown or missing Origin
      only means no `Allow-Origin` header. Callers that send no Origin (native builds, curl, server routes) must
      behave exactly as today.
    - Do NOT touch `public-invoice` / `public-package`. Their content-type-only contract is GOTCHAS §7.264. Their
      `:8081`-only local origins are documented in Stage 8, not changed.
14. In both functions' `Deno.serve`, wrap the existing handler with `withCors` (step 13). Do NOT change any other
    line of either handler.
    - ⚠ RISK 3 ASSERTION: `git diff` of both `index.ts` files shows only the import and the `withCors(` wrapper and
      its closing paren.
15. Unit test `_shared/cors.ts`: `supabase/functions/_shared/cors.test.ts`. Add it to the `TESTS` list in
    `generate-invoices/test.sh`. Its own check refuses to run if a `*.test.ts` on disk is missing from the list.
    Cases:
    - each of the 3 prod origins is echoed exactly
    - `http://localhost:3000`, `:3001`, `:3100`, `:8081`, `:8082` and `http://127.0.0.1:8081` are echoed
    - `https://admin.swimsync.sg.evil.com`, `http://swimsync.sg` (http), `https://evil.com`, `null` and a missing
      Origin get NO `Allow-Origin`
    - `Allow-Headers` ⊇ the 4 F7 headers; `Allow-Methods` contains `POST` and `OPTIONS`; `Vary` contains `Origin`
    - `OPTIONS` → status 204, `body === null`, and the fake handler was NOT called
    - `POST` → the handler's status and body are preserved, plus the CORS headers
    - `POST` without Origin → the handler runs, and the response has no `Allow-Origin`
    - ⚠ RISK 4 MITIGATION (§7.25, not vacuous): "red because the file does not exist yet" does not count. Prove it
      with 3 mutations of `cors.ts`, each seen red and then reverted:
      1. drop the OPTIONS short-circuit
      2. drop the header merge on handler responses
      3. replace the URL-based match with `origin.startsWith(allowed)`
      Record each red check in WORK NOTES. Assertion: `git diff --exit-code -- supabase/functions/_shared/cors.ts` is
      clean against the intended version afterwards.
    - ⚠ RISK 4 ASSERTION (header drift): the `Allow-Headers` list equals `corsHeaders['Access-Control-Allow-Headers']`
      from BOTH apps' installed `node_modules/@supabase/supabase-js/dist/cors.mjs`. If a future supabase-js bump adds
      a header, this file is the place to look; record that in the cors.ts header comment.
16. Local proof on v3 (whose gateway no longer adds CORS), with `functions serve` restarted on the fixed code:
    - curl the same preflight as step 12a at `127.0.0.1:54321`: expect 204,
      `Access-Control-Allow-Origin: http://localhost:3000`, and all 4 headers, for both functions.
    - ⚠ RISK 3 ASSERTION (the body code runs under v3; the env is injected):
      `curl -si -X POST http://127.0.0.1:54321/functions/v1/credit-note-emails -H 'Origin: http://localhost:3000' -H "Authorization: Bearer $ANON_KEY" -H "apikey: $ANON_KEY" -H 'content-type: application/json' -d '{"lesson_session_id":"00000000-0000-0000-0000-000000000000"}'`
      returns **401 `{"sent":0,"reason":"unauthorized"}`** with `Access-Control-Allow-Origin`. Take `ANON_KEY` from
      `status -o env`.
      - Fail: `reason: "internal"` means `SUPABASE_ANON_KEY` is missing in the v3 runtime, which is a blocker.
      - Same for `package-emails` with `{"type":"requested","package_id":"00000000-0000-0000-0000-000000000000"}` →
        401 `unauthorized`.
    - The "before" evidence is step 12a. `git stash` is blocked by a hook; do not use it.

### Stage 6 — Verify (40 min)
17. ⚠ RISK 6/7 MITIGATION (step): re-check `git worktree list` (root only), then `supabase db reset` on v3. This is
    the only local equivalent of CI's fresh `supabase start` + seed on v3. Then run `supabase test db`, then
    `generate-invoices/test.sh` **twice** (§7.15).
    - ASSERTION: the pgTAP total equals Stage 1's baseline. The Deno passed count equals the baseline **+ the new
      cors tests**, on both runs. Any other change is a lost or extra test.
18. `npm run typecheck` in both apps. Then `check-fixture-roundtrip.sh`.
    - ⚠ RISK 6 ASSERTION: commit (a) passes `scripts/check-runtime-identical.sh <base> <commit-a>` with exit 0. The
      CLI change, including any types-format diff, changes no runtime code in either app or in `supabase/functions`.
19. Single drivers, each as `run-all-drivers.sh --only <name>`. The name is the file without `verify-` and `.mjs`;
    `--only verify-smoke-app` matches nothing.
    - ⚠ RISK 3/7 MITIGATION, the list (confirm each exists as `drivers/verify-<name>.mjs` first):
      - `smoke-app`, `smoke-admin`
      - `coach-marking` (credit-note-emails request from the coach save)
      - `admin-lesson-detail` (admin save path)
      - `money-admin` (Credit Notes page; asserts 0 Resend calls)
      - `app-money`, `package-renewal`, `referrals` (`public-invoice` / `public-package` origins now enforced locally
        on v3)
      - `packages-admin`, `packages`
      - `invoice-admin`, `invoice-controls` (generate-invoices via the admin route)
    - ASSERTION: every one PASSes on :3000 / :8081. A red in `app-money` / `package-renewal` / `referrals` means the
      v3 local CORS change hit `public-*`. Stop; do not "fix" it by editing `public-*` Allow-Headers (§7.264).
    - PROHIBITION: no `run-all-drivers.sh` without `--only`, no `gh workflow run`, no `gh run rerun`. The nightly
      runs only when the user asks.
20. `/commit-review`, as 2 commits:
    - (a) CLI v3: pin, 3 types files, scripts, deploy skill, any runbook fixed under step 10a
    - (b) CORS fix + test
    - ⚠ RISK 8 MITIGATION: keep them as exactly these 2 commits. (a) must revert cleanly on its own (pin and types
      together), and so must (b).

### Stage 7 — Ship, in order (30 min)
21. Deploy functions first, one at a time, from the laptop (now v3), from a clean tree on commit (b).
    - ⚠ RISK 3/8 MITIGATION (step, before deploy):
      - `git status --short supabase/` is empty.
      - Record `supabase functions list --remote` (or the form Stage 2b proved) versions for both functions in WORK
        NOTES. These are the rollback reference and the "before" for the version bump.
      - Re-run F6, bare: `scripts/prod-query-ro.sh "select count(*) from credit_notes"` and
        `scripts/prod-query-ro.sh "select tenant_id, count(*) from parent_packages group by 1"`. Assertion: still 0
        credit notes and only the Little Orcas packages. If either grew, report to the user before deploying:
        deploying starts emails to those parents.
    - `supabase functions deploy credit-note-emails --yes`, then `package-emails --yes`.
    - `supabase functions list`: both versions bumped.
      - ⚠ RISK 3 ASSERTION: each version is exactly its recorded "before" + 1.
    - re-probe F5 against prod: expect 204 + `Access-Control-Allow-Origin: https://admin.swimsync.sg`.
      - ⚠ RISK 3 ASSERTIONS ("a 200 proves nothing"; each must hold for BOTH functions):
        1. F5 preflight with `Origin: https://admin.swimsync.sg` and the 4 F7 headers → 204. `Allow-Origin` echoes the
           origin, and `Allow-Headers` ⊇ the 4 headers.
        2. The same with `Origin: https://swimsync.sg` → echoed.
        3. `POST` with no Authorization/apikey → 401 whose body is the GATEWAY's (not `{"sent":…}`). This proves
           `verify_jwt` is still ON after a v3 deploy.
        4. `POST` with `Authorization: Bearer <prod anon key>` + apikey, `Origin: https://admin.swimsync.sg`, body `{}`
           → **400** with `"reason":"bad request"` AND `Access-Control-Allow-Origin` on the POST response. That header
           is the user-visible string only the new build has. `{}` cannot send an email.
        - PROHIBITION: no prod probe ever carries a real `credit_note_id` / `package_id` / `lesson_session_id` /
          `reward_id`.
      - If any assertion fails: roll back that function (see Rollback) before anything else. Do NOT merge to `main`.
22. Merge to `main` and push. This redeploys both web apps (no app code changed). Watch with
    `scripts/watch-deploy.sh`, then watch CI `backend-tests` (`scripts/watch-run.sh <id>`, never an inline loop,
    §7.340): G5 (types) and Deno ×2 go green on 3.6.0.
    - ⚠ RISK 6 ASSERTION: the CI run's "Install Supabase CLI" log shows 3.6.0, and G5, pgTAP, Deno ×2 and fixture
      roundtrip are all green. A red here: revert commit (a) on `main` (pin + types together) and push. Functions
      stay deployed: (b) is independent of the pin.
23. The nightly picks up the `ui-drivers.yml` pin on its next scheduled run. Read it; never dispatch it.
    - ⚠ RISK 7 MITIGATION: when reading that first v3 nightly, check first for the step-19 risk classes: `public-*`
      "not found", `status -o env` parsing, and `functions serve` start. A red is reported to the user with the
      driver name. Never re-run, and never dispatch a confirmation sweep without their yes.

### Stage 8 — Docs (20 min, D4)
24. GOTCHAS: new entry — v3 targets local by default, consent defaults to No, and use `--remote`/`--yes`/`--read-only`.
    Amend §7.264 with the v3.1 gateway change and F5. DEPLOYMENT §11 current procedure + LOCAL_DEV_GUIDE commands.
    Then `/update-docs` (HANDOVER/PRD) from main.
    - ⚠ RISK 9 MITIGATION (step): amend §7.264's sentence "Local runtime answers preflight itself…". On v3 it is
      false. State instead: locally, `public-*` now apply their own origin list, which allows only `:8081`, so a
      worktree on `:8082` sees "Invoice/Package not found". Add the same line to `docs/WORKTREES.md` §"Build, on a
      non-default port".
    - ⚠ RISK 1 MITIGATION (step): in `DEPLOYMENT.md`, rewrite only the procedure text, not the historical deploy-log
      rows (D4). Re-run the step-10 grep over `DEPLOYMENT.md` §11 procedure text. Assertion: zero hosted commands
      without a target.
    - PRD: record that package and credit-note emails now reach browsers (they had been silently failing since
      launch). This is a behaviour change, so it belongs in PRD. HANDOVER notes that `INVOICE_EMAILS=off` still
      governs invoice emails only.

## Rollback

- **Laptop:** use the durable 2.119.0 binary from step 2 (`~/.local/supabase-2.119.0/supabase`), put first on PATH,
  or `brew uninstall supabase` and then use that binary. Do NOT rely on `brew install supabase/tap/supabase@2`:
  unverified, and it installs latest v2, not 2.119.0. `supabase stop` before switching versions (never `--no-backup`).
- **CI:** revert commit (a). It holds the pin AND the regenerated types together, so G5 stays consistent.
- **Functions:** from a clean tree, `git switch --detach origin/main`. Before the merge, that is the old function
  code; after it, use the commit before the merge. Then `supabase functions deploy <name> --yes`, one at a time, and
  `git switch -`.
  - Assertion: `functions list` shows a new version, and the F5 preflight returns 400 again. That 400 is the
    pre-change behaviour: emails stop reaching browsers, nothing else changes.
  - The CORS change only adds headers and an OPTIONS branch.

## Definition of done

- Laptop and both CI workflows on 3.6.0. `backend-tests` green, including G5 and Deno ×2.
- `prod-query-ro.sh` works unattended and is still read-only: the write probe is refused, and the counts match
  Stage 1.
- The deploy skill can no longer push migrations to the wrong database: the step-10 grep shows zero untargeted
  hosted commands, and `db push --dry-run` precedes every push.
- Every live runbook command that touches prod is proven to target prod (Stage 2b table).
- Prod preflight to both email functions returns 204 with CORS headers, `verify_jwt` is still ON, and a `{}` POST
  returns 400 with `Allow-Origin`.
- Docs updated (Stage 8).

## Pre-commit gate

**Highest value. Any unticked box is a blocker:**
- [ ] Stage 2b table filled: every hosted command in the live runbooks shows the prod ref on its `Target:` line in
      the form we wrote down (RISK 1).
- [ ] Step-10 grep: zero untargeted hosted commands, and `--yes` appears only on `db push --yes --remote` and named
      `functions deploy` (RISK 1, 2).
- [ ] `withCors` wraps both handlers; the 3 mutation proofs were seen red; the `index.ts` diffs are wrapper-only
      (RISK 3, 4).
- [ ] Prod: preflight 204 + echoed origin, gateway 401 without JWT, `{}` → 400 with `Allow-Origin`, versions =
      before + 1 (RISK 3).
- [ ] `prod-query-ro.sh`: counts equal Stage 1, `transaction_read_only = on`, temp-table probe refused (RISK 5).

**All:**
- [ ] `git worktree list` = root only, before each `db reset` (Stage 1, step 17).
- [ ] 2.119.0 rollback binary on a durable path prints `2.119.0` (RISK 8).
- [ ] `supabase --version` = `3.6.0` exactly; `status-v2.env` and `status-v3.env` have the same keys and values
      (RISK 6).
- [ ] 3 type targets regenerated and byte-identical; format-only diff; `check-db-types.sh` exit 0 (RISK 6).
- [ ] The setup-cli 3.6.0 linux asset exists (RISK 6).
- [ ] Step 12a "before" probe recorded; step 16 local preflight 204 and authenticated POST → 401 `unauthorized`, not
      `internal` (RISK 3).
- [ ] pgTAP total = baseline; Deno = baseline + cors tests, ×2 (step 17).
- [ ] Both typechecks; fixture roundtrip; commit (a) `check-runtime-identical.sh` exit 0.
- [ ] All step-19 drivers PASS via `--only <name>`; no full sweep, no dispatch.
- [ ] F6 re-verified right before the deploy (RISK 3).
- [ ] Exactly 2 commits, (a) and (b), each revertable alone.
- [ ] §7.264 amended, WORKTREES note, DEPLOYMENT procedure grep clean (RISK 9).

## WORK NOTES
_(filled during Stages 1–7, 2026-12-11)_
- **Baseline (2.119.0):** pgTAP Files=100 Tests=2279 PASS · Deno 345 passed · prod functions: credit-note-emails v10,
  package-emails v12, generate-invoices v44, public-invoice v6, public-package v6 · prod migrations 189, 0 pending,
  latest remote 20261118000400 · prod-query: parent_packages 2, credit_notes 0, user `postgres`, read-only on.
- **Rollback binary:** `~/.local/supabase-2.119.0/supabase --version` = 2.119.0.
- **2.122 warnings:** `INBUCKET_URL` deprecated (nothing in the repo reads it; v3 status drops it) · typegen
  "unformatted" + adds `ComputedFields: never` per table. No `--linked` warning on 2.122.
- **brew:** the first `brew upgrade` hung 12 min on the ghcr.io bottle download; killed, retried with
  `HOMEBREW_NO_AUTO_UPDATE=1`, installed in < 5 min. `supabase --version` = `3.6.0`.
- **Stage 2 env:** status-v2 vs status-v3 — only `INBUCKET_URL` gone; API_URL / ANON_KEY / SERVICE_ROLE_KEY identical;
  no `Target:` on stdout. New v3 warnings: `auth.email.enable_signup` / `auth.sms.enable_signup` deprecated (v4) — left
  as is (semantics differ from `enabled`; a BACKLOG item, not this change).
- **Stage 2b target table (v3):** `migration list` → LOCAL · `migration list --remote` / `--linked` → prod ·
  `functions list` (bare and `--remote`) → prod · `secrets list` (bare and `--remote`) → prod. `--remote` output
  matched the baseline (0 pending, same versions).
- **Step 8 RE-PLANNED:** `--read-only` refuses the leading `SET TRANSACTION READ ONLY` (DbQueryReadOnlyStatementError).
  Measured: `--read-only` runs as `supabase_read_only_user`, transaction_read_only = on, default_transaction_read_only
  = on, rolbypassrls = true. So the script became `db query --read-only "<sql>" --remote` — the guard stays
  Postgres-level, now as a role that cannot write. Parity: parent_packages 2, credit_notes 0 (same as baseline);
  `create temp table` refused; `select 1; select 2` refused by the script. settings.local.json `ask` gained
  `supabase db query --remote:*` and `--read-only:*` (the `--linked` ask rule was already there and stays).
- **Stage 4 types:** v3 output = 2.119 output + 55 `ComputedFields` lines (53 `never`, plus
  `"credit_note_email_state"` and `"invoice_email_state" | "is_overdue"`) + the header comment. No Row/Insert/Update
  change. 3 targets byte-identical; check-db-types.sh exit 0; both app typechecks exit 0.
- **Step 12a local before-probe:** BOTH functions → `200`, `Allow-Origin: *`, echoed headers — the v3.6.0 LOCAL
  gateway still answers preflight itself (the v3.1 note did not apply locally). Per plan: the prod probes are the
  only proof. Consequence: the `public-*` :8081-only local risk (RISK 7) does not arise.
- **Step 15 mutation proofs:** 1 drop OPTIONS short-circuit → 1 failed · 2 drop header merge → 11 failed ·
  3 `startsWith` match → 2 failed. cors.ts restored byte-identical. 18 cors tests pass.
- **Step 16:** POST with anon key → 401 `unauthorized` from both functions (body code runs under v3, env injected);
  the local gateway overwrites `Allow-Origin` with `*` on responses too.
- **Step 17 (v3, after db reset):** pgTAP Files=100 Tests=2279 PASS (= baseline) · Deno 363 passed ×2 (= 345 + 18).
- **Step 18:** fixture roundtrip — all 49 fixtures OK.
- **Step 19 drivers (v3, each `--only`, fresh reset):** PASS ×12 — smoke-app, smoke-admin, coach-marking,
  admin-lesson-detail, money-admin, app-money, package-renewal, referrals, packages-admin, packages, invoice-admin,
  invoice-controls.
- Step 21 versions: credit-note-emails before 10 after … · package-emails before 12 after …
