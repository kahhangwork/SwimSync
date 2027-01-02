# SwimSync — Cloud deployment (§11)

Follow [verification](../01_SESSION_WORKFLOW.md#verification), [Local UAT](../01_SESSION_WORKFLOW.md#local-uat) and [post-deploy regression](../01_SESSION_WORKFLOW.md#post-deploy-nightly).

For every billing release, complete the [comparison](TESTING.md#release-billing-comparison)
before any production change, including a revert. The hook checks remote main and the live tag
when granting the two-hour mark and again before each production command. Run the commands in
[deploy](../.claude/skills/deploy/SKILL.md) individually. Only plain output redirection is accepted.

_Split out of `HANDOVER.md` on 2026-07-26. What is live, where it lives, and the config
traps hit while getting it there._

> **`git push … :main` IS a deploy step** — Cloudflare builds the three web sites from `main`. The
> Edge Functions are **not** deployed by a push; they need `supabase functions deploy`.
> For a backend-first change the order is **migrations → engine → apps**. See **§7.60**.

> **The section numbers here are load-bearing.** They are cited by bare number
> (`§7.41`, `§6`) from **781 places** across this repo — including inside **applied
> migrations** and Playwright drivers, where they can never be corrected. So: items keep
> their numbers forever. Append new ones at the end, never renumber, never reuse a retired
> number, and strike a dead item in place rather than deleting it.


> **Resolving a section number you see cited anywhere:**
> §3 → `HANDOVER.md` · §5 → `docs/TESTING.md` · §6 → `docs/ARCHITECTURE.md` ·
> §7 → `docs/GOTCHA_INDEX.md` · §8 → `HANDOVER.md` (session log) · §9 → `HANDOVER.md` ·
> §10, §12 → `docs/ARCHITECTURE.md` · §11 → `docs/DEPLOYMENT.md`.
> A bare `§11.6`-style number inside a PRD sentence means the **PRD's** §11 (edge cases) —
> check which document the sentence is about before following it.

---

## 11. Cloud deployment (live, free tier — 2026-07-12; custom domain + email 2026-07-14)

**Web-first, $0.** The user is on iPhone; rather than pay $99/yr for an iOS native
build, the Expo app is exported as a **static web app** and used in Safari. Native
store builds are deferred until the app "sticks."

| Piece | Where | Notes |
|-------|-------|-------|
| **Backend** | Supabase project `cdmjeyauhxcgulhbxmsb` (region ap-southeast-1) | Free tier. Linked via `supabase link`; schema via `supabase db push`. |
| **Edge Function** | `generate-invoices` deployed | Auth via `CRON_SECRET` secret (set with `supabase secrets set`). Cold-start ~5–8s. **Deployed by `supabase functions deploy generate-invoices` — a git push does NOT deploy it.** Now also emails parents on invoice creation (§8c); needs `RESEND_API_KEY` secret set, else it's a no-op. Redeployed 2026-07-17 with the timezone-correct default billing month (§8a), **2026-07-18** with the multi-class fix, the configurable run day, month sealing and the hard attendance block (§8a), **2026-07-19** with the effective-dated pricing engine (§8) then the **completed-month guard** (§8.6), and **2026-07-20** with package drawdown (§8.8), and **2026-07-27** with the attendance
window guard + per-date enrolment spans (§8.15), and **2026-08-02** with make-up bookings (PRD §7.20) — currently **platform version 18**. A **second function exists since 2026-07-20: `package-emails` v1** (purchase request/confirm emails; verify_jwt ON, no CRON_SECRET; same `RESEND_API_KEY`; **deployed separately** — deploying generate-invoices does not touch it). A **third since 2026-08-02: `public-invoice` v1** (the tokenized invoice page's data source + the sessionless "I've paid" claim; **verify_jwt = false, deliberately** — the 128-bit token is the access control, and this exists INSTEAD of an anon RPC, see `docs/ARCHITECTURE.md` §6; no secrets beyond the built-in service key; CORS pinned to swimsync.sg + localhost). `supabase functions list` is the honest answer for versions, not this cell. `APP_TIMEZONE` unset → defaults to `Asia/Singapore`. |
| **Admin panel** | Cloudflare Worker `swimsync-admin` → **https://admin.swimchapter.com** since 2 January 2027. `admin.swimsync.sg` forwards to it | Vercel holds a frozen spare: [going back](../features/deploy.md#after-the-switch-going-back-to-vercel). Its settings: Root `SwimChapterAdmin`, **framework preset = Next.js**. **Function region `sin1`** since 2026-11-16 (was `iad1`). Dashboard-only, §7.392. |
| **Mobile app (web)** | Cloudflare Worker `swimsync-app` → **https://app.swimchapter.com** since 2 January 2027. `swimsync.sg` and `www` forward to it, except payment, invitation and password links. The guides are `swimsync-docs` → **https://docs.swimchapter.com** | Vercel holds a frozen spare. Its settings: Root `SwimChapterApp`, **preset = Other** (`SwimChapterApp/vercel.json`: `expo export --platform web` → `dist`, SPA rewrite). **Function region `sin1`** since 2026-11-16 (was `iad1`). Dashboard-only, §7.392. |
| **Email** | **Resend** → sender `noreply@swimchapter.com` since 2 January 2027. All three keys allow every domain: a key limited to `swimsync.sg` can't send from the new address | Two paths: **(1) Auth emails** (password reset) via cloud custom SMTP `smtp.resend.com:465` (user `resend`, pass = Resend API key, dashboard-only); branded reset template (dashboard + `supabase/templates/recovery.html`); auth rate limit 2→~30/hr; confirmation **OFF** — and staying off (it stranded web parents). A branded `supabase/templates/confirmation.html` exists as of 2026-08-30 but is **DORMANT and never sent**; the local flag is held down by `SwimChapterAdmin/lib/authEmailConfig.drift.test.ts`, while the **hosted FLAG is readable** — `curl -s https://<ref>.supabase.co/auth/v1/settings -H "apikey: <anon>"`, where **`mailer_autoconfirm: true` means confirmations are OFF** (inverted; `true` is safe — confirmed on prod 2026-08-30). The hosted **template body** has no read-back and stays a dashboard check; `supabase config` has only `push`, no pull, and a push would carry the whole config surface including that toggle (§7.232). **(2) Invoice + package emails** (§8c) via the **Resend HTTP API** from the Edge Functions, keyed by the `RESEND_API_KEY` secret (same key) — set with `supabase secrets set`. **(3) Business-invite emails** (§8.9, 2026-07-21) via the Resend HTTP API from the **admin panel's Next.js route**, so `RESEND_API_KEY` is ALSO a **Vercel env var on the `swimsync-admin` project** — a Supabase secret is not visible to Vercel. The user reused the existing `swimsync-edge` Resend key rather than minting a second, so **rotating it takes down invoice, package AND invite email together**. Note the deliberate inversion: an invoice email is best-effort and swallowed, but the invite IS the deliverable, so a failed send surfaces the link in the UI instead. |
| **Domain / DNS** | `swimsync.sg` registered at **Exabytes**, DNS on **Cloudflare** | Web records (`@`, `www`, `admin`, `docs`) are **proxied**, each with a Worker route. They still name Vercel, so DNS-only sends visitors to the frozen spare: release there first. Without a route, proxied breaks Vercel SSL; apex uses Vercel's per-domain CNAME (`<hash>.vercel-dns-017.com`, Cloudflare-flattened). Resend records (`send` MX/SPF, `resend._domainkey`, `_dmarc`) coexist. `swimchapter.com` is on Cloudflare too: `app.`, `admin.` and `docs.` are custom domains on the three Workers. The bare domain and `www` have no record on purpose, a landing page may go there. Keep renewing `swimsync.sg`. **Supabase Site URL = `https://app.swimchapter.com`**; allow-list includes `/reset-password` and `/accept-invite` on `app.` and `admin.swimchapter.com`, `swimsync.sg/**`, `www.swimsync.sg/**`, `admin.swimsync.sg/**`. |

**The production join code is `SWIM-RVM9`** (Coach Kah Hang): the only route in for a new family at `swimsync.sg/welcome`, and
the re-entry route for one marked inactive. Read it from `tenants` before quoting it; this line is a hint.

**Secrets/keys** live only in the dashboards (never committed): Supabase project keys
(new-format `sb_publishable_…` / `sb_secret_…`) + `CRON_SECRET` are set as runtime secrets on the
admin Worker, with `RESEND_API_KEY` for invitation emails (the full list is `secrets.required` in `SwimChapterAdmin/wrangler.jsonc`), and public values as build variables on each Worker (see each `.env.example` for the var names). Local `.env` files
still point at the local stack for dev.

**Config gotchas hit during deploy (don't re-trip):**
1. **Next.js `15.2.0` is CVE-blocked by Vercel** — the build compiles then "Deployment
   failed". Bumped to `^15.5.20` (commit on `main`).
2. **Admin "No Output Directory named public"** = the Vercel **Framework Preset was
   "Other"**, not Next.js. Set it to Next.js.
3. **Cloud email confirmation defaults ON**; local had it off. A self-registering
   parent got stuck (see the `register.tsx` RN-web `Alert` bug in §9). Turned **Confirm
   email OFF** in Auth → Sign In/Providers → Email to match local.
4. **Auth redirect allow-list is dashboard-only on cloud** (not `config.toml`): Site URL
   = the mobile-web URL, plus `<mobile-web-url>/reset-password` (+ `/**`) in the redirect
   allow-list, for the password-reset flow. **See §7.41** — production's list and
   `config.toml` are two separate lists that nothing keeps in step, and in 2026-07-27 both
   were found wrong in different ways.
5. **An `A` record at the apex blocks a `CNAME` at the apex.** Cloudflare had imported
   parking `A` records for `@` when the domain was transferred; Vercel's apex CNAME cannot
   be added until those are **deleted**, and the error does not say so. Delete the parking
   records first, then add the Vercel record. (Promoted from §8k, 2026-07-14.)
6. **There is no service-role key locally, so destructive production work runs in the
   dashboard SQL editor.** The clean-slate wipe (2026-07-14) was `TRUNCATE` on the business
   tables + deleting non-superadmin `auth.users`, run in the Supabase dashboard's SQL
   editor — not from a local script, because the local `.env` holds only the local stack's
   keys. Expect to do the same for any future production data surgery, and note that this
   is precisely the path with **no migration record and no CI** — write down what you ran.
   (Promoted from §8k, 2026-07-14.)

7. **`anon`'s EXECUTE grants on production are a REAL number, and it was 49.** A remote
   grant dump on 2026-08-04 — the check §7.39 says is the only honest one — found
   **49 functions** in `public` granting EXECUTE to `anon`, almost all of them from
   cloud's project-level default privileges rather than from any migration in this repo.
   `20260804000200` took it to **18**, and all 18 are trigger / event-trigger functions,
   which Postgres never privilege-checks against the writing role and PostgREST does not
   expose. **The number goes back up on its own**: every new function created on cloud
   gets the default grant, so a migration that adds one and forgets the revoke restores
   the problem silently. Re-run after any migration that creates a function:
   ```bash
   supabase db dump --remote -f /tmp/prod.sql     # CLI v3: --remote, or it dumps LOCAL (§7.405)
   grep -E '^GRANT (ALL|EXECUTE) ON FUNCTION' /tmp/prod.sql | grep '"anon"'
   ```
   `supabase/tests/function_grants.test.sql` covers the *local* half of this and passes by
   construction for the cloud half — a green run there is not evidence about production.
   **Since `20260804000400` the automatic leak is closed**: default privileges no longer
   hand `anon` (or `PUBLIC`) a new function, table or sequence, and that migration carries
   its own probes which RAISE at apply time if the revoke ever stops taking. The dump above
   is still worth running after a migration that creates a function — it catches a
   `GRANT … TO anon` somebody wrote **on purpose**, which no default can prevent — but it is
   no longer the only thing standing between you and a silent hole. (2026-08-04.)

   **Extended the same day, because `anon` was only one cell of the grid.** Default
   privileges are **role × object type**, and three migrations each closed a different
   corner while all their probes passed: `000400` did functions for `anon` and `PUBLIC`,
   `000600` did tables and sequences for `authenticated`, and only a dump taken *after*
   `000600` landed revealed `GRANT ALL ON FUNCTIONS TO "authenticated"` still standing —
   closed by `000700` (§7.89). **Run this after ANY migration that touches privileges**;
   it checks the whole grid at once and must return **zero rows**:
   ```sql
   SELECT pg_get_userbyid(defaclrole), defaclnamespace::regnamespace, defaclobjtype, defaclacl
     FROM pg_default_acl
    WHERE pg_get_userbyid(defaclrole) = 'postgres'
      AND (defaclacl::text LIKE '%anon=%' OR defaclacl::text LIKE '%authenticated=%'
           OR defaclacl::text LIKE '%service_role=%');
   ```
   The `supabase_admin`-owned rows still name all three roles and are **deliberately left
   alone** — nothing in this repo creates objects as `supabase_admin`, and on cloud
   `postgres` may not hold the membership to change them. Don't "fix" them.

   **`service_role` joined the closed set on 2026-08-14 (`20260814000300`, §11.20)** — the
   `postgres`-owned default no longer hands it a new function, table or sequence either, so
   the grid query includes it above and must still return zero rows. It carries the same
   apply-time probes as `20260804000400`. The **existing 37 tables keep their `service_role`
   grants** — this closed the automatic leak for FUTURE objects only, so the consequence for
   every later migration is: a table/function a NEW feature needs from an edge function or
   admin route must `GRANT … TO service_role` explicitly, or the first call is a loud
   `permission denied` in dev (that is the intended failure mode, not a regression).

   **Re-run 2026-08-11 after `20260811000100`** (Wave 2 — created two trigger functions and
   re-created two RPCs under new signatures): `anon` EXECUTE still **18**, unchanged from the
   2026-08-04 baseline, so the automatic leak stayed closed across a migration that creates
   functions. The dump also confirmed the half a `db push` cannot: **both old signatures are
   gone** (`book_makeup(uuid,date,uuid)`, `close_student_enrolment(uuid,boolean)`) and both
   new ones carry `TO "authenticated"`. That check is worth copying whenever a signature
   changes — the grant is only half of it, and a surviving old overload is the other half
   (§7.124). ⚠ **Grep the dump with QUOTED identifiers** (`"public"."book_makeup"`): a
   `public.book_makeup` pattern matches nothing and reads exactly like a failed deploy.

   **Re-run 2026-08-12 after `20260812000100`** (the roster guard — creates one function,
   `sessions_i_am_main_on(uuid[])`, and replaces `assign_session_coach`): `anon` EXECUTE
   still **18**, unchanged from the 2026-08-04 baseline for the third migration running, so
   the closed leak has now survived three function-creating migrations. The new function
   carries `REVOKE ALL … FROM PUBLIC` plus `TO "service_role"` and `TO "authenticated"` and
   nothing else. **Nothing about this one needed the signature half of the check** — it adds
   an overload-free new name and replaces an existing signature in place, so there was no old
   overload to strand (contrast Wave 2, above, where that half was the point).

   **`service_role` still gets a default EXECUTE on every new function, and that is the
   untouched-by-design cell** (§8.29 scoped the sweep to the client roles). Observed
   2026-08-06: `is_tenant_owner()` and `profile_reference_columns()` came out of
   `20260806000100` with a cloud-side `GRANT … TO service_role` neither migration wrote,
   while the four co-admin RPCs don't — they carry an explicit
   `REVOKE … FROM service_role`. Harmless for these (both are `auth.uid()`-keyed or
   catalog reads), but it is a standing local/cloud drift: don't read a service_role grant
   in a remote dump as evidence someone granted it.

   **Confirmed a third time 2026-08-09, and the shape is now clear enough to predict.**
   `20260809000100` shipped three functions. The two its migration wrote explicit REVOKEs
   for — `next_package_ref` and `assign_parent_package_reference` — came out of the dump
   with **no grant lines at all**. The one it didn't, `pin_parent_package_reference`, came
   out with `GRANT ALL … TO "service_role"`. So the rule is simply: **whatever you do not
   revoke, `service_role` gets.** The dump's `anon` count stayed at **18**, unchanged,
   which is `20260804000400` doing its job. `pin_parent_package_reference` was left as-is
   because it matches eight sibling pin/enforce trigger functions
   (`pin_parent_identity`, `pin_student_tenant`, `pin_package_product_terms`, …) and
   trigger functions are not privilege-checked and not exposed by PostgREST — but the
   inconsistency with `pin_invoice_public_fields`, which *does* carry a
   `REVOKE … FROM PUBLIC`, is real. **This is the evidence base for the `service_role`
   audit queued in `BACKLOG.md`; do not close individual cells of it one migration at a
   time.**

   **Fourth confirmation, 2026-08-09 (`20260809000200`).** The rule now predicts the dump
   exactly. That migration creates one function, `audit_student_update()`, and writes no
   grant of its own; the dump came back with
   `REVOKE ALL … FROM PUBLIC` + `GRANT ALL … TO "service_role"` — the PUBLIC half is
   `20260804000400` still holding, the `service_role` half is the cloud default. The `anon`
   EXECUTE count stayed at **18**. Left as-is for the same reason as
   `pin_parent_package_reference`: it matches its sibling trigger functions, and trigger
   functions are neither privilege-checked by Postgres nor exposed by PostgREST. **Predicting
   the dump is not a substitute for taking it** — §7.39 is that the local stack cannot
   reproduce cloud's defaults at all, so the prediction is only ever a hypothesis until the
   dump confirms it.

   **Fifth confirmation, 2026-08-09 (`20260809000300`) — and this one tested the rule from
   the OTHER side.** Every previous data point was a function whose migration wrote no
   REVOKE, so cloud filled the gap. This migration explicitly revoked all three of its
   functions from `PUBLIC, anon, authenticated, service_role`, and the dump came back with
   **no `service_role` line for any of them** — `deactivate_class` and `reactivate_class`
   carry `REVOKE ALL … FROM PUBLIC` + `GRANT ALL … TO "authenticated"` (from the separate
   `20260809000400`), and `class_unmarked_lesson_dates` carries the REVOKE and **nothing
   else**: callable by nobody, which is what an internal `SECURITY DEFINER` helper should
   be. So the rule holds in both directions — *whatever you do not revoke, `service_role`
   gets; whatever you do revoke, stays revoked.* An explicit revoke is the whole fix, and
   it costs one line. `anon` EXECUTE stayed at **18**; `GRANT ALL ON TABLE … TO
   "authenticated"` stayed at **0**.

   **This is also the first deploy to use the grant itself as the ordering mechanism.**
   `20260809000300` shipped the RPCs with no grant at all, and `20260809000400` — a
   separately-numbered file, pushed only *after* `supabase functions list` confirmed the new
   engine — added `GRANT EXECUTE … TO authenticated`. §7.87 turned into a feature flag:
   between the two pushes nothing could reach `deactivate_class()`, which was the point,
   because the old engine still filtered `is_active` and a deactivation in that window would
   have been a permanent underbill. Today, commit the later migration in a separate release.
   `supabase db push` applies everything pending (§7.49, §7.30). The deploy hook requires
   each release to use its reviewed Supabase tree unchanged.

8. **Production's client-role grants are a DECLARED SET now, and the dump is how you check
   it.** Since `20260804000600` `authenticated` holds a table privilege only where a policy
   could permit it. Verified on production 2026-08-04: **zero** `GRANT ALL ON TABLE … TO
   "authenticated"` (it was 37, i.e. every table), and the 37 tables now carry exactly
   13 × `SELECT,INSERT,UPDATE,DELETE`, 9 × `SELECT`, 6 × `SELECT,UPDATE`,
   5 × `SELECT,INSERT,UPDATE`, 3 × `SELECT,INSERT`, 1 × `SELECT,DELETE` — matching local
   shape for shape. `anon` holds nothing on any table.
   ```bash
   grep -cE '^GRANT ALL ON TABLE .* TO "authenticated"' /tmp/prod.sql   # expect 0
   grep -E  '^GRANT .* ON TABLE .* TO "authenticated"' /tmp/prod.sql | sed -E 's/ ON TABLE.*//' | sort | uniq -c
   ```
   **What this costs on every future migration, and it is deliberate:** a new table or
   function is reachable by **nobody** until its own migration grants it, and a migration
   that adds a policy must add the matching `GRANT`. Both fail loudly in development
   instead of silently in production, and `supabase/tests/table_grants.test.sql` re-proves
   the whole invariant on every CI run — including against a blanket re-grant, which is the
   shortcut this creates the temptation for (§7.87). Rollback, if a whitelist ever turns
   out to be wrong in a way the migration's own probes did not catch:
   `supabase/rollback/20260804_authenticated_grants_DOWN.sql`. (2026-08-04.)

9. **THE APPS SHIPPED AHEAD OF THEIR MIGRATION, AND NOBODY IN THE CHAIN COULD HAVE SEEN IT**
   (2026-08-11, Wave 3). Two worktrees each pushed their branch to `main` — which **is** the
   app deploy (§7.60) — and both correctly believed they were finished: a worktree may not
   author a migration, so neither owned `20260811000200`, and each verified its own deploy by
   grepping the served bundle. Production therefore ran an admin page calling
   `assign_session_coach()` and a coach app calling `coach_is_main_on_session()` against a
   database that had neither. Found only by running `supabase migration list --linked` in the
   root session afterwards and seeing an **empty `remote` column** — the check this file has
   told you to run after every backend change since §8.
   - **The structural gap: splitting a wave across worktrees splits the deploy, and no
     worktree can see the whole of it.** The migration is the root checkout's to push, and
     it must go **before** the first app branch lands, not after the last.
   - Fixed forward, which was the right call: the migration is purely additive, ships an
     empty table, and its one narrowing needs roster data that did not exist — so applying it
     late was safe where rolling back two app deploys would not have been. **That safety was
     a property of this particular migration, not of the mistake.**
   - Verified after the fact: `remote` filled, 0 pending, all 9 new objects present, the 8
     widened policies each carrying their roster branch in production, `session_pay_amount`
     at exactly two arities (§7.124), `anon` EXECUTE still **18** and no new object granted to
     it, and **0** blanket `GRANT ALL ON TABLE … authenticated`.
   - `supabase db push` printed the `pgdelta` certificate stack trace **and** `Finished` for
     the **fourth** time. It is normal output. `supabase migration list --linked` is the fact.

**A committed rollback file is not a verified one — EXECUTE it before shipping the
migration it undoes** (§7.93, added 2026-08-07). The pattern the row above established is
right and should continue; what it was missing is the run. Doing it for
`20260806_markable_floor_DOWN.sql` found **two** bugs in that file, one of which produced
perfectly valid SQL that restored `book_trial()` with three of its four safety refusals
silently deleted (§7.92). Neither was findable by reading. The check that catches
everything is a `pg_get_functiondef()` diff of every touched function against its
pre-migration definition — **byte-identical**, not merely "ran without error" — plus a
re-run of the pre-migration test file under the rolled-back schema. Budget ~10 minutes and
three `supabase db reset` cycles.

**Verified live** end to end via `run-ui-playwright` against the cloud URLs (all three
roles): parent register → add child → superadmin assign → coach attendance → **manual
invoice via the Edge Function** ($25) → parent sees invoice → **coach PayNow QR upload
to Storage** (GET 200 image/png) → parent sees the QR.

**Invoicing is manual:** on the 1st, the superadmin opens the admin **Invoices** page →
pick the month → **Generate Invoices** (no cron; a paused free project wouldn't run it).

---

10. **A SCHEMA CHANGE THAT DROPS A COLUMN OPENS A WINDOW THE §7.123 SHIM DOES NOT COVER.**
    `20260812000200` (2026-08-12) was deployed migration-first, correctly: `55dd76e` alone to
    `main`, `db push`, `migration list --linked` showing **0 pending**, then the app commits.
    The 4-arg `assign_session_coach` shim was written precisely to survive that window — and
    it did — but the same migration **dropped `session_coaches.role`**, and four `.select()`
    calls in the still-deployed bundle named that column. Each returns a PostgREST 400, so for
    the length of the window the admin's **Lesson Coaches page and the coach app's Schedule
    fetch were both failing**. A signature shim cannot cover a dropped column; nothing can
    except keeping the window short. **Budget the two pushes back to back, and check the
    client `.select()` list as carefully as the RPC signatures** (§7.145).
    - `db push` printed the `pgdelta` certificate stack trace *and* `Finished` for the
      **fourth** time. It is the normal output. `migration list --linked` is the fact.
    - Post-deploy grant dump: `anon` EXECUTE still **18**, none of them this wave's; both new
      tables carry `authenticated` = SELECT/INSERT/UPDATE/DELETE matching their `FOR ALL`
      policies, and no blanket grant.
    - **Verifying the served bundle differs by app.** The Expo app is one bundle, so
      `curl https://swimsync.sg` + grep for a new string is a real check. The Next.js admin
      code-splits per route, so grep **that route's own chunk**: the login redirect is
      client-side, so an unauthenticated `curl https://admin.swimsync.sg/<route>` returns 200
      with `/_next/static/chunks/app/(admin)/<route>/page-<hash>.js` (and its siblings) in the
      HTML — fetch those and grep. *Corrected 2026-10-09:* this said every route redirected
      first, leaving only login-shared chunks (a vacuous grep); measured on `/packages`,
      `/dashboard`, `/students`, `/invoices`, `/platform`, all 200 with their page chunk. A
      grep of `/login`'s chunks alone is still vacuous. Control: the string must not exist
      before the change (§7.31, §7.101).
    - **The shim removal shipped on schedule: `20260812000300` (2026-08-12), applied to
      production.** The gate was honoured as written — the user opened the live Classes
      drawer and saw the shadow section (the Expo bundle was also grepped, which counts
      only for the app half). Post-deploy dump: `anon` EXECUTE still 18, zero
      `session_coach_role` remnants. Rollback: `supabase/rollback/20260812000300_…_DOWN.sql`,
      committed before the deploy and rehearsed byte-identical.

11. **Wave 4 deploy record (2026-08-12): the §11.9 order held, and it was additive-only.**
    `20260812000400` (`326f0f4`) landed on `main` alone; the user ran `supabase db push`
    themselves (the session's permission layer blocks a production push from the agent —
    expect to hand that command over); `migration list --linked` remote column filled (the
    `pgdelta` certificate stack trace printed for the **fifth** time — normal output); grant
    dump: `anon` EXECUTE still **18**, the new function's remote ACL exactly
    `REVOKE … FROM PUBLIC` + `GRANT … TO authenticated`. Only then did the app commit
    (`b81e5bf`) land. Rollback `supabase/rollback/20260812_unbilled_sealed_lessons_DOWN.sql`,
    committed before the deploy and rehearsed. **The admin serve-check for a
    renders-only-with-data feature:** the report section proves nothing when production has
    no orphans, but the Sidebar fires `rpc/unbilled_sealed_lessons` on **every** admin page
    — DevTools → Network → filter `unbilled`; a 200 with `[]` is the new build seen working
    (item 10's "a query the page must have made", §7.31).

12. **Wave 5 chunk 1 deploy record (2026-08-13): owner transfer, the §11.9 order held.**
    `20260813000100` (`dde26a3`) landed on `main` alone; `supabase db push` ran **from the
    session this time** (item 11's "permission layer blocks it" did not recur — don't
    assume either way, just run it and hand over if refused); the `pgdelta` certificate
    stack trace printed for the **sixth** time (normal output); `migration list --linked`
    remote column filled. Grant dump: `anon` EXECUTE still **18**, both new functions
    `authenticated`-only. Only then did the app commit (`abc4956`) land. Rollback
    `supabase/rollback/20260813_owner_transfer_DOWN.sql`, committed before the deploy and
    rehearsed byte-identical. **The admin serve-check for interaction-only UI:** the
    Change-owner modal fires `rpc/platform_tenant_admins` only when opened, so the check
    is opening it live — the user did, and DevTools showed the 200 (item 10's method).

13. **Wave 5 chunk 2 deploy record (2026-08-13): disable a coach, the §11.9 order held,
    additive-only.** `20260813000200` (`953e085`) landed on `main` alone; the session's
    own `supabase db push` was **blocked by the permission layer** (item 11's situation,
    opposite verdict to item 12 — don't assume either way), so the user ran it via the
    `!` prefix; the `pgdelta` certificate stack trace printed for the **seventh** time
    (normal output); `migration list --linked` remote column filled. No dropped columns
    and no signature changes, so neither the §7.145 window nor §7.123's class could
    occur. Grant dump: `anon` EXECUTE still **18**, both new RPCs `authenticated`-only.
    Then the app commit (`f5d91aa`) landed with the PRD/BACKLOG edits in the same push.
    Rollback `supabase/rollback/20260813_disable_coach_DOWN.sql`, committed before the
    deploy and rehearsed both directions (DOWN → 780 green → re-apply → 835 green).
    **Serve-check:** the Coaches page renders the Disable button on load (not
    interaction-only, unlike item 12), so the user opening the live page and seeing the
    button IS the check — they did, 2026-08-13.

14. **Wave 5 chunk 3 deploy record (2026-08-13): tenant suspension — the wave's widest
    blast radius, and the full §7.60 order (migrations → engine → apps) for the first
    time since Wave 4.** `20260813000300` (`9e5b82a`) landed on `main` alone; the
    sandbox again blocked `db push` (item 13's situation), the user ran it via `!`; the
    `pgdelta` stack trace printed for the **eighth** time (normal); `migration list
    --linked` remote filled, 0 pending. **Grant dump — the load-bearing check of the
    wave** (§7.150: the overview's return-type change forced a DROP+regrant): `anon`
    EXECUTE still **18**; all four functions (`tenant_suspended`, `suspend_tenant`,
    `unsuspend_tenant`, `platform_tenant_overview`) exactly `REVOKE PUBLIC` + `GRANT
    authenticated`, no `service_role` line. Then `supabase functions deploy
    generate-invoices` → **v21 ACTIVE** (confirmed by `functions list`, never assumed);
    then the app commit (`9c1279c`, with PRD/BACKLOG in the same push) → `main`.
    Rollback `supabase/rollback/20260813_tenant_suspension_DOWN.sql` — the widest of
    the wave (15 policies, 7 function bodies, the overview WITH its grants and comment)
    — committed before the deploy, rehearsed both directions (DOWN → 835 green →
    re-apply → 923 green). **Serve-check:** the Platform page is interaction-only for
    everyone but the platform admin (item 12's shape) — the check is the user opening
    `admin.swimsync.sg/platform` and seeing the Suspend action beside each business.

15. **Deploy record (2026-08-13): the admin audit trail survives deletion — and the
    serve-check that a 200 could not have given.** `20260813000400` (`519eba8`) landed on
    `main` alone. **The A1 gate ran first and it was NOT a formality:** the plan expected
    one production admin and the query returned **three**, each in a different tenant —
    but all three `is_owner`, and an owner was already undeletable (only a tenant's owner
    may call the RPC, and it refuses `p_profile_id = auth.uid()`), so the change removed
    nothing from anyone. Sandbox blocked `db push` again (items 13-14's situation), the
    user ran it via `!`; the `pgdelta` stack trace printed for the **ninth** time
    (normal); `migration list --linked` remote filled, 0 pending. **Grant dump:** `anon`
    EXECUTE still **18**; `prepare_admin_delete` exactly `{postgres, authenticated}` and
    `profile_reference_columns` exactly `{postgres, service_role}` — both **unchanged**,
    which was the point: the migration issues no `GRANT`/`REVOKE` at all, since
    `CREATE OR REPLACE` preserves the ACL and re-granting would be the blanket re-grant
    §7.87 forbids. ⚠ **The review's claim that `profile_reference_columns` carried a
    `GRANT … TO authenticated` was FALSE** (`co_admins.sql:333-334` are two REVOKEs); it
    needs none, because its only caller is `SECURITY DEFINER`.
    **The deployed BODY was verified, not just the version row** — `db dump --linked`
    grepped: new refusal sentence present, `audit_log` exclusion gone (0 hits), and the
    purge statement present **only as a comment** (0 non-comment occurrences). Then the
    app commit (`ee15814`), and the §7.31/§7.51 serve-check on the built bundle: the
    served `app/(admin)/admins/page-*.js` chunk hash moved `0c143b4d…` → `c8dbdcdcb5…`
    and contains the new copy. Confirmed by scanning for the **old** string first, so the
    method was proven able to see the component before the absence of the new string was
    trusted. Rollback
    `supabase/rollback/20260813_audit_survives_admin_delete_DOWN.sql` committed before the
    deploy, bodies captured from `db dump --linked` of the live remote (§7.40) and
    verified byte-identical to `20260806000100`; rehearsed both directions (DOWN → 4 of
    40 red → re-apply → 925 green).
    No production tenant is suspended and none should be: the deploy's correct visible
    effect is two dormant buttons.

16. **Deploy record (2026-08-14): the Attendance Coach column speaks the money axis —
    APP-ONLY, so Vercel-from-`main` was the whole deploy.** `f2fd7bc` — no migration, no
    edge function, no grant surface, so none of §11.9's ordering applied. Pushing to `main`
    was blocked by the permission layer (items 13-15's situation); the user ran the
    `git push … :main` via the `!` prefix. CI green (4m34s). **§7.31/§7.51 serve-check:**
    the served `app/(admin)/attendance/page-ab051a173639470d.js` chunk contains `(shadow)`,
    `Could not resolve who taught each lesson`, and `main_coach_id`, and the **old**
    access-axis embed `coaches(id, profiles(full_name))` is **absent** (0 hits) — proven by
    checking the old string was gone, not only that the new one is present. **Correct
    visible effect on production: none** — one coach, who is also the admin, and no class
    handed over, so money axis == access axis until a second coach exists (§3 DORMANT).

17. **Deploy record (2026-08-14): the student-rename feature — the §11.9 order held, run for
    real for the first time in a while.** A backend-first change in two pushes. **Migration
    alone** (`1030c88`, `20260814000100_rename_student`) → `main`; then `supabase db push` (the
    `pgdelta` cert stack trace printed for the **tenth** time — normal, §7.49) → `migration list
    --linked` remote column filled, 0 pending → **grant dump**: `rename_student` is
    `REVOKE PUBLIC` + `GRANT authenticated` only (no `anon`/`service_role`), `anon` EXECUTE total
    still **18**. Only then the **app** (`c009945`) → `main`, so Vercel never built an app calling
    an RPC production lacked. Both pushes and the `db push` were run by the user via `!` (the
    permission layer blocked them). CI green on both. **§7.31 serve-check:** the served
    `students/page-*.js` chunk contains `Save name` + `rename_student`, and `claims/page-*.js`
    contains `Name on your roster after linking` + the "Rename them from the Students list"
    message. **Visible effect on production: immediate and real** — unlike the money-axis deploy,
    this one is usable the moment it lands (the admin can rename any child), and Anya-type
    placeholders can be corrected now.

18. **Deploy record (2026-08-14): the duplicate-banner narrowing — app-only, and the
    serve-check by CHUNK HASH not by string.** `70b5e32`, no migration/grant/edge surface, so
    Vercel-from-`main` was the whole deploy (pushed via `!`). CI green (4m35s). **The §7.31 catch:
    a pure LOGIC change adds no user-visible string to grep for** — the fix is a boolean in
    `duplicateStudents.ts`. So the serve-check is §7.51's other half: the served
    `students/page-*.js` chunk hash moved `bc711a33…` (the rename deploy) → `4d4a0dc3…`, proving
    the new bundle shipped. Behaviour: the "possible duplicate" banner no longer flags a claimed
    child against an un-claimed look-alike (PRD §7.18).

19. **Deploy record (2026-08-14): the Add-student duplicate warning — backend-first, §11.9 order
    held, grant dump clean.** Two pushes. **Migration alone** (`920ead6`,
    `20260814000200_find_roster_duplicates`) → `main`; then `supabase db push` (the `pgdelta` cert
    stack trace printed again — normal, §7.49) → `migration list --linked` remote column filled, 0
    pending → **grant dump** (`supabase db dump --linked`): `find_roster_duplicates` is
    `REVOKE PUBLIC` + `GRANT authenticated` only (no `anon`/`service_role`), `anon` EXECUTE total
    still **18**. Only then the **app** (`95c9304`) → `main`, so Vercel never built an app calling
    an RPC production lacked. CI green on both. **§7.31 serve-check NOT completed:** the admin
    Students page is auth-gated, so its `page-*.js` chunk hash is not exposed to an unauthenticated
    fetch and the App-Router route→chunk manifest is not public; completing it would mean logging
    into **production** (real data, no legitimate test account), so it was left. Standing in for it:
    CI built the exact `main` commit, and byte-identical code passed the local browser pass 11/11.
    Behaviour: Students → Add student warns on a possible roster duplicate before creating an
    unregistered child (PRD §7.18).

20. **Deploy record (2026-08-14): turn off the `service_role` default-privilege grant —
    backend-only, no app change.** `8263f73`, migration `20260814000300`, the sibling of
    `20260804000400` (which did `anon` + `PUBLIC`). Order: migration → `main` (git push, no app
    surface to sequence against) → `supabase db push`. **The apply-time probe RAN ON PRODUCTION
    and passed** — `NOTICE: service_role default-privilege probes clean: functions, tables,
    sequences` — which is the *only* place the FUNCTIONS half is meaningful (§7.39: local and
    cloud `postgres` defaults disagree exactly there). `pgdelta` cert stack trace printed again
    (normal, §7.49). `migration list --linked` remote column filled through `…000300`, 0 pending.
    Grant check: the schema dump excludes `postgres`-owned default ACLs by construction, so the
    behavioural probe on prod is the proof, not a dump grep; the §11.7 grid query now includes
    `service_role` and must return zero rows. **Rollback rehearsed locally** — the committed DOWN
    (`supabase/rollback/20260814_service_role_default_privileges_DOWN.sql`) restores the default
    (a fresh object grants `service_role` again), then re-revoked to leave local matching `main`.
    **The 37 existing tables were NOT swept** (deliberate — `generate-invoices` reads 21 of them
    through `service_role`); this closes the automatic leak for FUTURE objects only. No behaviour
    a user can see changed. See §11.7 for the standing consequence for later migrations.

21. **Deploy record (2026-08-15): weeks / start-date / holiday-extension packages —
    migrations + engine + apps, LIVE.** Commits `a9c578a` (backend) + `c544f74` (apps),
    migrations `20260814000400`…`20260815000400`. The full backend-first sequence, done
    correctly **after getting it wrong first**: the apps commit was pushed to `main` (which
    deploys Vercel) BEFORE the schema was on prod — the §7.60 trap, third time — and the live
    Packages/Billing pages would have queried columns/RPCs prod lacked. **Recovery, now the
    worked pattern for this mistake:** `git revert` the frontend commit (Vercel rebuilds the
    apps at the safe pre-feature state; the backend commit stays on `main`, inert because a git
    push applies neither migrations nor the engine), deploy the backend, then re-land the
    frontend (`git cherry-pick`). Order actually followed: (1) `supabase db push` — 6 migrations,
    `migration list --linked` remote filled, backfills touched **0 rows** (prod holds no
    packages, so no expiry moved); (2) rollback DOWN rehearsed locally then committed
    (`supabase/rollback/20260815_package_weeks_holidays_DOWN.sql`, `98cecbb`) — owed *before* the
    push, done after; (3) `supabase functions deploy generate-invoices` (v22, downloaded bundle
    grep-confirmed `recompute_package_extensions`); (4) **grant dump** (`supabase db dump
    --linked`): all 6 new functions `REVOKE…PUBLIC` + `authenticated`/`service_role` only, zero
    `anon`; `package_extension_events` SELECT-only, `tenant_public_holidays` all four verbs — the
    whitelist; (5) re-land apps → Vercel. The engine now recomputes holiday extensions before
    every billing run. **Dormant on prod:** no package is sold, so start-date, holiday extension,
    acknowledge and manual-extend have never fired on real data — first firing is the first sale.
    The one UI check the auth gate blocks (a served-bundle grep, §11.19's problem) stands: log in
    and open Packages / Holidays.

22. **Deploy record (2026-08-15): package RENEWAL AUTOMATION — migrations A+B + two edge
    functions + apps, LIVE.** Commits `8173e8d`→`d2d5a2a` on `main`. This time the §7.60
    order was followed cleanly (no revert dance): backend to prod FIRST, apps LAST.
    Sequence: (1) `supabase db push` — migrations `20260815000500` (offers) + `20260815000600`
    (default packages); `migration list --linked` remote filled for both; the token backfill
    (`public_token` on existing `parent_packages`) minted for prod's real rows. The `pgdelta`
    cert stack trace printed again alongside `Finished` — normal (§7.55), not an incident.
    (2) `supabase functions deploy public-package` (NEW, v1, `verify_jwt: false` from
    `config.toml`) + `package-emails` (v2, the `offered` type). **No `generate-invoices`
    redeploy** — `core.ts` was untouched; only the SQL functions it reads changed. **No new
    function secret** — the offer email's `APP_URL` defaults to `https://swimsync.sg`.
    (3) RISK 11 assertion on prod: `curl "$FN/public-package?token=zz"` → `{"error":"not_found"}`
    **404, not 401** — the anon path works. (4) **Grant dump** (`supabase db dump --linked`):
    `anon` EXECUTE still **18** (none this wave's); the §11.7 default-privilege grid still
    zero rows; the three new client RPCs (`create_package_offer`, `package_renewal_candidates`,
    `student_package_coverage`) `authenticated`+`service_role` only. (5) Apps → `main` (Vercel):
    the served parent bundle grep-confirmed new strings ("Prefer a different package", "has
    prepared your next package"); a follow-up push (`d2d5a2a`) moved the Students class controls
    into the Actions drawer. **Rollback cover:** committed DOWN files for A and B
    (`supabase/rollback/20260815000500_…_DOWN.sql`, `…000600_…_DOWN.sql`, `6f43ee2`), rehearsed
    locally (B-then-A → coverage test 22/22, triggers back to pre-A). **Dormant on prod:** no
    renewal offer has been created, so supersede, the public `/package` page, and the RISK
    1/2/4/12 guards have never fired on real data — first firing is the first offer.

23. **Deploy record (2026-08-15): parent REFERRAL CODES — migration + two edge functions +
    apps, LIVE.** Commits `71056d7`→`54dbd3e` on `main`. §7.60 order followed cleanly (backend
    to prod FIRST, apps LAST, no revert dance). Sequence: (1) `supabase db push` — migration
    `20260815000700_referrals.sql`; the `pgdelta` cert stack trace printed again alongside
    `Finished` — normal (§7.55), not an incident; `migration list --linked` `remote` filled.
    The migration's backfill (`amount_payable = total_value`) and the `assign_referral_code`
    trigger minted `REF-` codes for prod's real `parent_tenants` rows — expected, harmless.
    (2) `supabase functions deploy public-package` (**v2** — `amount` is now `amount_payable`
    plus `discount_amount`/`total_value`, `verify_jwt: false`) + `package-emails` (**v3** — the
    `referral_reward` type, RISK 3 recipient path). **No `generate-invoices` redeploy** —
    `core.ts` untouched. **No new secret.** (3) **Grant dump** (`supabase db dump --linked`):
    `anon` EXECUTE still **18** — all trigger functions (the excluded kind), **none this wave's**;
    the DROP+recreated `join_tenant_by_code` came back `REVOKE PUBLIC`+`GRANT authenticated`,
    **no `anon`** (the §7.168/RISK 8 failure mode did NOT occur); all 7 referral RPCs
    `authenticated` only; `referrals`+`referral_rewards` SELECT-to-`authenticated` /
    ALL-to-`service_role`, no `anon` — the declared whitelist. (4) Apps → `main` (Vercel): the
    served parent bundle (`entry-784f93eb…js`, hash changed from the pre-push build) grep-confirmed
    "Your referral code", "Join or referral code", "REF-ABCDE", "first package is discounted";
    admin `GET /referrals` → **200** (a route that 404'd before this deploy — §11.19's honest
    signal for an authed page). (5) **RISK 12 invisibility checks on prod:** `SELECT count(*)
    FROM parent_packages WHERE amount_payable IS DISTINCT FROM total_value` = **0** and
    `… WHERE referral_enabled` = **0**. **Rollback cover:** committed DOWN
    (`supabase/rollback/20260815000700_referrals_DOWN.sql`), **rehearsed** locally (UP→DOWN
    restores `join_tenant_by_code`/`handle_new_user`/`enforce_parent_package_lifecycle`
    byte-identical). **Dormant on prod:** no business has `referral_enabled`, so no code, reward,
    conversion or same-household guard has fired on real data — first firing is the first business
    that turns it on. Six gotchas: §7.164–§7.169.

24. **Deploy record (2026-08-16): invoice-email delivery tracking + retry** (§8.63). Backend-only,
    no `core.ts` change, no app change. Order followed: (1) **RISK 2 read-only count on prod** —
    `invoices` held exactly 7 rows, all `2026-07`, all `paid` → blanket backfill confirmed
    correct (re-emailing a settled invoice is noise). (2) **Migration** `20260816000100`
    (`supabase db push`) — nullable `invoices.invoice_email_sent_at` + blanket back-stamp to
    `generated_at`; the pgdelta cert stack trace printed alongside `Finished` again (§7.55, normal).
    `migration list --linked` shows `remote` filled; `invoice_email_sent_at IS NULL` = **0**;
    all 7 stamped `= generated_at`. (3) **Grant dump (RISK 8) clean** — `invoices` grants
    unchanged (`authenticated` SELECT,UPDATE · `service_role` full · no `anon`); no grant added.
    (4) **Edge function** `supabase functions deploy generate-invoices` → **version 23 ACTIVE**
    (verify_jwt false). **Rollback cover:** committed DOWN
    (`supabase/rollback/20260816000100_invoice_email_sent_at_DOWN.sql`), rehearsed UP→DOWN→UP
    locally. **Dormant on prod:** 0 unsent invoices, so retry has re-sent nothing — first firing
    is the first real dropped send (next: the August run, early September). Two gotchas:
    §7.170–§7.171. Plan: `docs/plans/archive/INVOICE_EMAIL_RETRY_PLAN.md`.

25. **Deploy record (2026-08-17): credit-note email notifications** (§8.64). The first deploy
    in this project whose **apps** had to wait on a **new edge function** — the coach app and
    the admin panel both call `credit-note-emails`, so pushing `main` first would have shipped
    two callers of a function that did not exist. Order followed, backend-first (§7.60):
    (1) **RISK 1 read-only count on prod** — `credit_notes` held **0 rows** (via
    `supabase db dump --linked --data-only`; the same dump showed `invoices` = 7, matching
    §11.24, which is what makes the read trustworthy). That is the whole risk answered: a bare
    `ADD COLUMN` would have flagged the entire credit-note history "Not emailed" beside a live
    Resend button, and there **is** no history, so the in-file backfill was a no-op on prod.
    (2) **Migration** `20260817000100` — nullable `credit_notes.email_sent_at` + backfill in the
    same file; pgdelta cert stack trace alongside `Finished` **again** (normal, ~7th time);
    `migration list --linked` **0 pending**; post-push `email_sent_at IS NULL` = **0**
    (vacuously — the table is empty; it proves the backfill left nothing behind, not that it
    stamped anything). (3) **Grant dump clean** — `credit_notes` unchanged
    (`authenticated` **SELECT only** · `service_role` ALL · no column-level ACL), `anon` EXECUTE
    still **18**. It also **confirmed §7.172 on production**: `tenant_suspended` is granted to
    `authenticated` only, no `service_role` — the absence is the correct state, and had the
    fail-open bug been "fixed" with a GRANT this dump would show the drift. (4) **Edge function**
    `supabase functions deploy credit-note-emails` → **version 1 ACTIVE, `verify_jwt: true`**
    (no `config.toml` entry needed — it defaults ON, same as `package-emails`). **FIVE functions
    now exist.** (5) **Apps LAST** — `git push origin feat/credit-note-emails:main`
    (`69111df..4288e4c`).
    **Deploy proof (§7.31 — a 200 proves nothing):** the first bundle fetch after the push served
    the **old** build; polling until the Expo hash changed (`784f93eb` → `f9a05efc`) and the new
    bundle contained `credit-note-emails` is what confirmed it. The admin's Credit Notes chunk is
    **code-split behind auth**, so a bundle grep cannot reach it without logging in — that half
    was confirmed by the user opening Admin → Credit Notes and seeing the new **Parent notified**
    column render. Record that limitation: for auth-gated admin pages, the bundle-grep proof is
    unavailable and a human check is the substitute.
    **Rollback cover:** committed DOWN
    (`supabase/rollback/20260817000100_credit_note_email_sent_at_DOWN.sql`), rehearsed
    UP→DOWN→DOWN(idempotent)→UP locally; its header carries the ordering constraint (revert the
    apps and the function BEFORE dropping the column). **Dormant on prod, both halves:** 0 credit
    notes exist, so nothing has been emailed and the Resend button has no row to act on. First
    firing is the first post-billing attendance edit that leaves `present`/`trial_paid`.
    Four gotchas: **§7.172–§7.175**. Plan: `docs/plans/archive/CREDIT_NOTE_EMAIL_PLAN.md`.

26. **Deploy record (2026-08-17): Wave C — five APP-ONLY features, one push** (§8.66). CSV
    export, convert-a-trial, parent upcoming-lessons, book-a-make-up-from-Attendance, and the
    Change History page. **No migration, no edge function** — so the order inverts §11.9: there
    was nothing to land first, and a single `git push origin main` (`c4d78f5..4891744`) is the
    whole deploy, Vercel rebuilding both sites. CI green before relying on it.
    **Deploy proof, and a NEW technique that fixes §11.25's gap:** the parent app half is a
    public SPA bundle, confirmed the normal way (poll `swimsync.sg`'s `/_expo/.../entry-*.js`
    until it carries the new subtitle string — the old build served for **~15 min**; Vercel was
    slow, not stuck). The admin half added a **new route** `/history`, and an auth-gated page's
    bundle can't be grepped anonymously (§11.25's limitation) — **but a route that did not exist
    in the prior build returns 404, and 200 once deployed**, with no login needed. Existing
    routes (`/invoices`) return 200 throughout, a nonexistent path (`/zzz`) stays 404, so
    `admin.swimsync.sg/history` flipping 404→200 is a clean per-deploy admin signal whenever a
    release adds a route. **Rollback:** app-only, so Vercel's "promote previous deployment" is
    the whole plan — no DOWN file. **Dormant/low-exposure on prod:** the make-up and convert
    actions need data states prod's single private-coach account rarely has; Change History shows
    the real trail immediately (verified live — actor resolves to a name, diffs render).

27. **Deploy record (2026-08-17): admin UI polish — two APP-ONLY pushes** (§8.67). (1)
    `43bef0c` responsive auto-scaling (root font-size media queries), (2) `88d88a5` collapsible
    grouped sidebar + label/route renames. No migration, no edge function — Vercel builds both
    sites from `main`. **A GitHub OUTAGE hit mid-session:** the push landed on GitHub's `main`
    (confirmed via `git ls-remote origin main`) but Vercel's auto-deploy webhook never fired —
    the Deployments page showed a **"GitHub Outage"** banner and the newest build was the prior
    commit. Fix that worked: Vercel dashboard → **Create Deployment** → branch `main` →
    Production (deploys the pushed commit without waiting on the webhook). **Deploy proof:** grep
    the served admin CSS bundle for the new `@media … font-size` rules (public, un-gated), and
    hit `admin.swimsync.sg/lesson-coaches` — a **308 redirect to `/substitutes`** only exists in
    the new build. **Rollback:** app-only — Vercel "promote previous deployment", no DOWN file.
    **Reference:** the responsive `*/`-in-CSS-comment build break is §7.181; the
    build-vs-dev `.next` corruption is §7.182; the flat-`NAV`-as-security invariant is §7.183.

28. **Deploy record (2026-08-18): Wave D — ordering-guard + credit-lock + admin void** (§8.69).
    Order run: RISK-7 prod dry-run (read-only, clean) → `supabase db push` applied migrations
    `20260818000200` (`apply_credit_to_invoice`) + `000300` (`void_credit_note` + `credit_applications.reversed_at`
    + trigger v9) → `supabase functions deploy generate-invoices` (**v24**, guard + RPC call) →
    `supabase functions deploy credit-note-emails` (**v2**, reversed filter) → grant dump →
    `git push origin main` LAST (admin Void button + CN001 copy; Vercel). Still **five** edge functions —
    two got new versions, none added. **Grants confirmed on prod:** `apply_credit_to_invoice` =
    service_role EXECUTE only; `void_credit_note` = authenticated EXECUTE only. **Deploy proof:** each
    function `download`ed and `git status` clean (§7.187), versions via `functions list`; app build is
    auth-gated (confirm Vercel green in the dashboard, §11.27). **Rollback:** committed + rehearsed DOWN
    files for both migrations (`supabase/rollback/20260818000200…`, `…000300…`) — the void DOWN's header
    caveats that dropping `reversed_at` after a live void erases which draws were reversed. Full record +
    RISK gates: `docs/plans/archive/CREDIT_NOTE_AND_MARKABLE_FLOOR_PLAN.md`.

29. **Deploy record (2026-08-19): event-driven public-holiday voids** (§8.70). An **expand/contract**
    across 8 migrations, sequenced so the contract never runs before the apps. Order run: prod dry-run
    (reachable, 8 pending) → **held the contract migration back** by renaming it `…001100_holiday_contract.sql.hold`
    (the CLI only picks up `<ts>_name.sql`; §7.49's move-the-file, done via extension) → `supabase db push`
    applied `20260818000400`–`001000` (7) → `supabase functions deploy generate-invoices` (**v25**, recompute
    call removed) → `git push origin …:main` (both apps; Vercel) → **GATE:** grepped the served parent Expo
    bundle — `ph_extension_weeks`/`ph_ack_weeks_parent` = 0 hits, `holiday_extension_days` = 6 + "Public Holiday"
    = 1 (new build live) → renamed the contract back and `supabase db push` applied `…001100` (drops the
    weeks/ack columns + `recompute_package_extensions` + `acknowledge_*`). `migration list --linked` confirms
    all 8 `remote` filled. The `pgdelta` cert stack trace printed on both pushes and is the normal §7.55 noise.
    **Rollback:** `supabase/rollback/20260818_holiday_attendance_DOWN.sql` (rehearsed locally; dormant-safe —
    prod holds 0 packages/0 holidays). Runbook: `docs/plans/archive/HOLIDAY_ATTENDANCE_RUNBOOK.md`. **Grant dump
    confirmed clean on prod 2026-08-19** (§7.39/§7.89): `anon` holds no EXECUTE on any new function and no
    SELECT on `package_holiday_extensions`; `authenticated` has EXECUTE only on `mark_day_holiday`/`unmark_day_holiday`
    and SELECT-only on the state table; `recompute_package_extensions`/`acknowledge_*` and the weeks/ack columns
    are gone.

30. **Deploy record (2026-08-19): admin calendar + lesson page** (§8.71). Slice-by-slice, the
    migrations→apps order held by construction: `supabase db push` applied `20260819000100`
    (capacity/colour columns + the `audit_log_insert` arm) and `migration list --linked` showed it
    remote **before** the Classes-form UI that selects `capacity`/`colour` merged to `main` — a
    column-adding migration and the UI that reads the column ship in different vehicles, and the UI
    first would have 400'd the Classes page for every tenant. **Grant dump after:** `anon` EXECUTE
    still **18**; the policy body on prod matches; `authenticated` holds SELECT,INSERT on `audit_log`
    (unchanged — the widening is policy-only). Then three `git push …:main` (A-UI, B, C), each
    proven by a served-bundle grep (`"Calendar colour"` in the classes chunk, `"Every lesson of every
    coach"` in the calendar chunk; §7.31). No edge function changed. **Rollback:**
    `supabase/rollback/20260819000100_class_capacity_colour_DOWN.sql` (rehearsed: exactly pgTAP test 7
    — the admin audit row — reddens, UP restores it). Plan + inline risk gates:
    `docs/plans/archive/ADMIN_CALENDAR_PLAN.md`.

31. **Deploy record (2026-08-21): capacity hard limit + holiday retirement boundary + Lessons
    badge** (§8.73, `docs/plans/archive/CAPACITY_HOLIDAY_BADGE_PLAN.md`). Backend-first, three migrations one
    at a time, **no engine change** (`core.ts` untouched — the SQL functions it reads changed, not the
    engine). Sequence: (1) `supabase db push` — `20260820000100` (holiday SGT `>=`), `20260820000200`
    (capacity: two ungranted helpers, `book_makeup`/`book_trial` CREATE OR REPLACE same-signature, the
    `enforce_class_capacity` trigger), `20260820000300` (the granted `tenant_unmarked_lesson_count`);
    `migration list --linked` shows all three `remote` filled; the `pgdelta` cert stack trace printed
    again alongside `Finished` — normal (§7.55), not an incident; the apply-time DO probes (§7.87) ran
    on prod without aborting, which IS the grant assertion. (2) **Grant dump** (`supabase db dump
    --linked`): `class_effective_capacity` / `class_expected_count` `REVOKE … PUBLIC` with **no**
    grant (callable by nobody), `tenant_unmarked_lesson_count` `authenticated` only, the two RPCs
    unchanged, **zero `anon`** anywhere — clean. (3) apps to `main` → Vercel (Sidebar badge + lesson
    page's removed "Book anyway"). **Rollback:** three committed DOWN files, each rehearsed locally
    (§7.93). **Dormant on prod:** production classes carry no `capacity`/`default_capacity`, so the
    hard limit refuses nothing until a maximum is set; the badge shows the real needs-marking backlog
    immediately. Pre-deploy Senior-Engineer review (Fable agent) fixed two test time-bombs (§7.194)
    and a dead trigger arm before the push.

32. **Deploy record (2026-08-21): refuse a no-op substitute** (§8.74, §7.197). One migration,
    `20260821000100` — `assign_session_coach` (3-arg) CREATE OR REPLACE, **same signature**, adds a guard
    refusing the paid coach (`class_rate_on().paid_coach_id`) as their own substitute. Sequence: (1)
    `supabase db push` — `migration list --linked` shows `remote` filled; the `pgdelta` cert stack trace
    printed alongside `Finished` again (§7.55, normal). (2) **No grant dump** — CREATE OR REPLACE of an
    already-granted function, no new object, no privilege change. (3) apps to `main` → Vercel (picker
    relabel + hide the paid coach on both substitute surfaces), both builds green. **No engine change**
    (`core.ts` untouched). **Rollback:** committed `20260821000100_..._DOWN.sql` restores the pre-guard
    body. **Dormant on prod:** single private coach = paid coach = the class coach, so the picker sits
    empty and the guard's first real firing needs a second coach.

33. **Deploy record (2026-08-21): two hardening guards on `classes`** (§8.75, §7.198/§7.199). Two
    migrations: `20260821000200` (capacity `FOR UPDATE` last-seat lock — three CREATE OR REPLACE, **same
    signatures**) and `20260821000300` (raw-`UPDATE` retirement guard — a **new** `assert_class_retirable()`
    revoked-from-all, a **new** BEFORE UPDATE trigger, and `deactivate_class` CREATE OR REPLACE to delegate).
    Sequence: (1) `supabase db push` — the `pgdelta` cert stack trace printed alongside `Finished` again
    (§7.55, normal); `migration list --linked` shows `remote` filled for **both**. (2) **Object + grant
    check** via `supabase db dump --linked`: the 3 `FOR UPDATE` lock statements present, `trg_class_retirement_guard`
    present, both new functions `REVOKE ALL … FROM PUBLIC`, **zero `anon`** on the new function; the
    migrations' own apply-time DO-block probes asserted the same on prod (a migration commits only if they
    pass). **No table grant touched** (§7.87 whitelist unchanged). (3) **No app or engine deploy** —
    `core.ts` untouched, no app code changed (both apps call the RPCs, never raw writes on `classes`).
    **Rollback (documented, not a committed DOWN file — additive guards, visible/reversible failure mode):**
    re-apply the function bodies from `20260820000200` + `20260809000300` (both unchanged in git) and
    `DROP TRIGGER trg_class_retirement_guard` + `DROP FUNCTION guard_class_retirement, assert_class_retirable`.
    **Dormant on prod:** one admin cannot race the last seat, and every retire goes through the RPC today —
    first real firing needs a second admin or a parent self-enrol path. A pre-commit Fable review closed a
    date-move sibling hole (§7.199) before the push.

34. **Deploy record (2026-08-21): booking-vs-concurrent-retire race** (§8.77, §7.200). One migration,
    `20260821000400` — two CREATE OR REPLACE, **same signatures** (`book_makeup`, `book_trial`): the
    capacity block becomes a lock-first / re-check-`is_active` / count block, closing the race a booking ran
    against a simultaneous `deactivate_class()`. Sequence: (1) `supabase db push` — the `pgdelta` cert stack
    trace printed alongside `Finished` again (§7.55, normal); `migration list --linked` shows `remote` filled
    for `20260821000400`, **0 pending**. (2) **No grant dump needed** — same-signature CREATE OR REPLACE
    preserves ACLs, no new object, no privilege touched (§11.32 pattern, not §11.33); the migration's own
    apply-time DO-block probes asserted EXECUTE-for-authenticated / none-for-anon / lock-present /
    is_active-recheck-present on prod (a migration commits only if they pass). (3) **No app or engine
    deploy** — `core.ts` untouched, no app code changed (both apps call the RPCs). **Rollback (documented,
    not a committed DOWN — same-signature replace):** re-apply the `book_makeup`/`book_trial` bodies from
    `20260821000200` (unchanged in git). **Dormant on prod:** one admin cannot race themselves; first real
    firing needs a second admin. The ROSTER-axis twin (`enforce_enrolment_schedule`) is filed in `BACKLOG.md`,
    not deployed.

35. **Deploy record (2026-08-21): enrolment-vs-concurrent-retire race** (§8.78, §7.201). One migration,
    `20260821000500` — one CREATE OR REPLACE of the trigger function `enforce_enrolment_schedule`, adding
    `FOR UPDATE` to its class read so `is_active` is read under a lock (the roster-axis twin of §11.34's
    booking fix). Sequence: (1) `supabase db push` — printed a `failed to cache migrations catalog` pgdelta
    warning alongside `Finished` (same harmless cache/cert noise as the §7.55 stack trace); `Applying …
    20260821000500` printed and `migration list --linked` shows `remote` filled, **0 pending**. (2) **No
    grant dump** — same-signature CREATE OR REPLACE of a trigger function (no EXECUTE grant to move), no new
    object except… none; the migration's own DO-block probe asserted the `FOR UPDATE` present and the trigger
    intact on prod. (3) **No app or engine deploy** — `core.ts` untouched, no app change. **Rollback
    (documented, not a committed DOWN — same-signature replace):** re-apply the `enforce_enrolment_schedule`
    body from `20260811000100` (unchanged in git). **Dormant on prod:** assignment is a superadmin action;
    one admin cannot race themselves — first firing needs a second admin.

36. **Deploy record (2026-08-21): `add_unclaimed_student` ONGOING arm is admin-only** (§8.79, §7.202). One
    migration, `20260821000600` — one CREATE OR REPLACE of `add_unclaimed_student`, **same signature**: the
    `'ongoing'` branch drops the class's-own-coach OR-arm and now requires `is_tenant_admin()`, matching the
    `'trial'` branch. Sequence: (1) `supabase db push` — the `failed to cache migrations catalog` pgdelta
    cert warning printed alongside `Applying … 20260821000600` and `Finished` (the §7.55 harmless noise, seen
    4× now); `migration list --linked` shows `remote` filled, **0 pending**. (2) **No grant dump** —
    same-signature CREATE OR REPLACE preserves ACLs, no privilege touched (§11.32 pattern). (3) **No app or
    engine deploy** — `core.ts` untouched; no coach UI ever reached the arm and both live callers are the
    admin panel, so nothing app-side changed (the main push rebuilt the unchanged apps on Vercel). **Rollback
    is a COMMITTED DOWN this time** (`supabase/rollback/20260821000600_ongoing_admin_only_DOWN.sql`, rehearsed
    locally — applying it turns the two flipped assertions red, re-applying forward returns green), the
    §11 pattern to copy rather than a git re-apply. **No-op on prod:** the one coach IS the admin, so the arm
    could not have fired; the deploy keeps prod = `main` and closes the hole before a second coach exists.

37. **Deploy record (2026-08-21): advance-cancel a lesson — the FULL sequence, migration → engine → apps**
    (§7.203, §7.204; PRD §7.6 *Advance-cancel*; plan `docs/plans/archive/UPCOMING_LESSONS_COMPLETE_PLAN.md` Phase B).
    One migration `20260821000700`: three new `lesson_sessions` columns + two CHECKs, two NEW functions
    (`cancel_lesson`, `restore_lesson`), seven same-signature CREATE OR REPLACEs (both guard triggers, both
    booking RPCs, `schedule_extra_lesson`, the two "owed a mark" SQL copies, both holiday-void RPCs).
    Sequence: (1) `migration list --linked` — exactly one pending. (2) `supabase db push` — the pgdelta
    `pgdelta-target-ca.crt ENOENT` event-loop trace printed alongside `Finished` (§7.55's harmless noise, 5×
    now); `migration list --linked` → `remote` filled, **0 pending**. (3) **Remote grant dump**
    (`supabase db dump --linked -f …`): both new functions show exactly `REVOKE ALL … FROM PUBLIC` +
    `GRANT ALL … TO "authenticated"` and **no `anon` line** (plan RISK 7 — the deploy blocker that did not
    fire); both CHECK constraints present; `guard_attendance_date`'s new refusal text present in the dump.
    (4) **Engine**: `supabase functions deploy generate-invoices` — the FIRST attempt died bundling on a
    transient TLS `peer closed connection` while fetching a remote import (version stayed 25; nothing
    deployed); the retry deployed → `functions list` shows **v26**. Don't read a bundling failure as a code
    problem — re-run once before diagnosing. (5) **Apps LAST**: `git push origin db/advance-cancel-lesson:main`
    (`39affa9..6c0fe21`); the served-bundle gate passed 45 s later — `swimsync.sg`'s
    `/_expo/static/js/web/entry-….js` contains `Cancelled by your admin`, a string only the new build has
    (§7.31). The admin panel's new strings sit behind the auth gate (§11.19's problem) — confirm by logging in
    and opening a future lesson: *Cancel this lesson* in the header. **Rollback is a COMMITTED DOWN**
    (`supabase/rollback/20260821000700_advance_cancel_lesson_DOWN.sql`, generated from `pg_get_functiondef()`
    of the nine pre-migration bodies, rehearsed locally: apply → probes pass → re-apply → 1322 green); its
    header names the one data consequence (a cancelled row's bare session survives as 'scheduled' and would
    then EXPECT its children — 0 such rows on prod today). **Dormant on prod by construction:** no lesson
    has been cancelled, so every new refusal, the trigger arm and the engine branch have never fired there;
    first firing is the first *Cancel this lesson*.

38. **Deploy record (2026-08-22): advance-cancel EXTENDS a prepaid package — and the app went to `main` BEFORE
    the migration reached prod (the §11.9 mistake, AGAIN).** (§7.205; PRD §7.6.) One migration
    `20260821000800`: additive column `cancel_extension_days` + state table `package_cancel_extensions`,
    `package_effective_end` 4→5 args (DROP+CREATE, re-granted), three same-signature CREATE OR REPLACEs
    (lifecycle, `extend_package`, `apply_holiday_reconcile`), new `apply_cancel_reconcile` + a 3-trigger fan.
    **NO engine deploy** — the only `core.ts` change was a comment (transpiled bundle identical). **What went
    wrong:** both commits (migration `b7ce435`, surfaces `81046a0`) were pushed to `main` together via
    `/commit-review`, which is the Vercel app deploy — so the parent Billing / admin Packages pages, which now
    `SELECT cancel_extension_days`, were deploying against a prod DB that lacked the column. **Recovery:** the
    user ran `supabase db push` immediately after (sandbox blocks it; run via `!`), so the migration almost
    certainly beat the Vercel build — near-zero broken window. (1) `migration list --linked` → `remote` filled,
    **0 pending** (the check that reveals this class of mistake — the pgdelta `ENOENT` trace printed alongside
    `Finished` again, harmless). (2) **Remote grant dump** (`db dump --linked`): all three new functions
    `REVOKE ALL … FROM PUBLIC`; `package_effective_end` grants only `authenticated`+`service_role`; **no `anon`
    line**. Rollback: committed DOWN, rehearsed (restores the 4-arg formula and the three callers
    byte-identical). **This deploy is why the `/deploy` skill now exists** (§11.9 + §7.60 codified with a hard
    gate: `migration list --linked` must be 0-pending before any app push). Also this session, no migration:
    the **unassigned-children sidebar badge** (`08b87ed`, app-only, push = deploy) and the **`/deploy` skill**
    (`ceea58b`, `.claude/` tooling, no deploy surface). **Dormant on prod:** 0 packages, so the extension has
    never fired.

39. **Deploy record (2026-08-22): partial-payment via `debit_balance` — the §11.9 mistake made AGAIN, then
    RECOVERED cleanly.** (§7.206; PRD §5.6; `docs/plans/archive/PARTIAL_PAYMENT_PLAN.md`; §8.83.) Migration
    `20260822000100`: additive `invoices.balance_adjustment`, `parent_tenant_balances.debit_balance` (CHECK ≥ 0),
    `credit_applications.debited_at/by`; three same-signature CREATE OR REPLACEs (`void_credit_note`,
    `handle_attendance_update`, `apply_credit_to_invoice`). Engine `generate-invoices` **v26→v27** (behavioural:
    folds the debit). **What went wrong:** the whole feature — migration + engine + APP UI — was committed and
    pushed to `main` in one go (`ccb7a53`), so the parent invoice / admin invoices pages, which now `SELECT
    balance_adjustment`, deployed via Vercel against a prod DB lacking the column. **Recovery, the pattern to
    copy:** immediately reverted ONLY the two app files from `main` (`cbcc58f`, a git action, no prod write) so
    Vercel rebuilt safe apps; kept the backend on `main`; then ran `/deploy` in order — `supabase db push`
    (migration list --linked **0 pending**; pgdelta `ENOENT` trace harmless as always), remote grant dump
    (`apply`→service_role, `void`→authenticated, **no `anon`**; `handle_attendance_update`'s anon grant is
    pre-existing, CREATE OR REPLACE preserves ACLs), `functions deploy generate-invoices` (v27); ── GATE ── then
    re-applied the app UI (`153662d`) LAST, now backed by the column. Rollback: committed DOWN
    (`20260822000100_..._DOWN.sql`), rehearsed (guard refuses to drop columns holding real debit state; clean
    apply + re-apply, suite green). **Dormant on prod:** 0 credit notes, so no void has posted a debit — first
    firing is the first void of a credit drawn against a PAID invoice.

40. **Deploy record (2026-08-23): partial-payment follow-ups — the FULL sequence, done IN ORDER (§11.9 avoided).**
    (§7.207–§7.209; PRD §5.6; `docs/plans/archive/PARTIAL_PAYMENT_FOLLOWUPS_PLAN.md`; §8.84.) Migration `20260822000200`:
    additive `credit_applications.folded_at/folded_invoice_id/written_off_at/written_off_by`; three same-signature
    CREATE OR REPLACEs (`apply_credit_to_invoice`, `handle_attendance_update`, `guard_parent_offboard_balance`);
    one new `BEFORE UPDATE` trigger on `parent_tenants`; one NEW SECURITY DEFINER fn `write_off_parent_balance`.
    **Engine UNCHANGED** (`core.ts` untouched — the fold is all in-SQL; no version bump). App change: admin
    Invoices + Parents pages. Sequence: (1) `supabase db push` — `20260822000200` remote filled, `migration list
    --linked` **0 pending** (pgdelta `ENOENT` cert trace alongside `Finished`, harmless as always). (2) **Remote
    grant dump** — `write_off_parent_balance` is `REVOKE ALL … FROM PUBLIC` + `GRANT … authenticated`, **no
    `anon`** (§7.39 passed). (3) ── GATE: 0 pending + grants clean ── (4) apps → `main` LAST (`git push …:main`,
    `040d3ab..62f3ab7`, Vercel rebuild); live admin 200. Rollback: committed DOWN (`20260822000200_..._DOWN.sql`),
    rehearsed twice (guard refuses to drop columns holding `folded_at`/`written_off_at` state; clean apply +
    teardown + re-apply, suite green). A `/plan-review` and a pre-merge senior-engineer review caught a CRITICAL
    lock-ordering double-refund (§7.207) and the collect-now UNIQUE trap (§7.208) before they shipped. **Dormant on
    prod:** 0 credit notes — first firing is the first re-correction of a pending voided-and-debited note, or the
    first write-off.

41. **Deploy record (2026-08-24, SGT: pushed 2026-08-23 late — owner-only accounting page — FULL sequence IN ORDER.**
    (PRD §7.23; `docs/plans/archive/ACCOUNTING_PAGE_PLAN.md`; §8.87.) Migration `20260823000100`: TWO new SECURITY DEFINER
    read-only fns (`accounting_months`, `accounting_summary`), no column/table/policy. **Engine UNCHANGED**
    (`core.ts` untouched — no version bump). App change: admin `/accounting` page + nav. Sequence: (1) `supabase db
    push` — `20260823000100` remote filled, `migration list --linked` **0 pending** (pgdelta cert trace alongside
    `Finished`, harmless). (2) **Remote grant dump** — both fns `REVOKE ALL … FROM PUBLIC` + `GRANT … authenticated`,
    **no `anon`/`PUBLIC`** (§7.39 passed). (3) ── GATE: 0 pending + grants clean ── (4) apps → `main` LAST (`git push
    …:main`, `19cdb3e..0146a80`, Vercel). (5) **Post-deploy proof via the §11.25-gap technique** (§8.64): the page is
    auth-gated so its bundle can't be grepped from the login route, but the **route chunk that did not exist before**
    — `/_next/static/chunks/app/%28admin%29/accounting/page-*.js` — is served anonymously and contains `Run coach
    payouts to see` / `Owner only` / `accounting_summary`. Rollback: committed + rehearsed DOWN
    (`20260823000100_..._DOWN.sql`, UP→DOWN→UP clean — both fns drop and restore; read-only, no data). `/plan-review`
    + a pre-commit senior review caught a draft-adjustment wrong-number (a `final` figure that could still move) and
    a stale-response race before they shipped. **Dormant on prod:** no sealed month carries a settlement/rated coach
    yet, and no owner has opened the page — first real figures appear the first time an owner views a billed month.

42. **Deploy record (2026-08-24): location entity (EXPAND phase) — FULL sequence IN ORDER (§11.9 avoided).**
    (PRD §7.24; `docs/plans/archive/LOCATION_ENTITY_PLAN.md`; §8.88.) Migration `20260824000100`: new `locations` table (RLS,
    grants, archive + cross-tenant guards), `classes.location_id` FK, backfill (prod's one Buona Vista location),
    bidirectional sync trigger, `set_class_terms` DROP+CREATE to 12-arg (`p_location_id` last). **Engine UNCHANGED**
    (`core.ts` untouched). App change: admin `/locations` page + nav + class form/list; mobile coach filters + parent
    address/notes. Cross-check (Step 2): the apps `.select("locations(…)")`, call `set_class_terms(p_location_id)`, and
    read/write `locations` — all migration-dependent, so the migration is a HARD PREDECESSOR. Sequence: (1) `supabase
    db push` — `20260824000100` remote filled, **0 pending** (pgdelta cert trace alongside `Finished`, harmless; the
    `.hold` CONTRACT migration correctly SKIPPED — "file name must match pattern"). (2) **Remote grant dump** — new
    12-arg `set_class_terms` `REVOKE ALL FROM PUBLIC` + `GRANT authenticated`, `locations` `authenticated`+`service_role`,
    **no `anon`** (§7.39). (3) ── GATE: 0 pending + grants clean, no engine dep ── (4) apps → `main` LAST (`git push
    …:main`, `9fd867e..4727381`, Vercel). (5) **Post-deploy proof:** `admin.swimsync.sg/locations` → **200** while a
    bogus route → **404** (the new route resolves; a 200 alone proves nothing, the 404 contrast is the proof, §7.51);
    parent app 200. Rollback: committed + rehearsed DOWN (`20260824000100_..._DOWN.sql`, UP→DOWN→UP clean, restores the
    11-arg fn, anon-revoke included). **CONTRACT (column drop) NOT deployed** — held as `..._contract.sql.hold`, lands
    LAST after a fixture sweep (~50 pgTAP + seed.sql + `disable_coach`, §7.211). **Dormant on prod:** one backfilled
    location, no admin has opened the page — real the day a second location is added.

43. **Deploy record (2026-08-24): location entity (CONTRACT phase) — the one-way column DROP, landed LAST.**
    (PRD §7.24; `docs/plans/archive/LOCATION_ENTITY_PLAN.md`; §8.89.) `20260824000200_..._contract.sql` un-held after its
    fixture sweep — 51 pgTAP + `seed.sql` + 14 UI driver fixtures/teardowns + 3 `verify-*.mjs` (§7.214). Sets
    `location_id` NOT NULL, DROPs `location_name`/`location_address`, drops the sync trigger, redefines `disable_coach`
    to stop reading the dropped record fields (§7.211). Sequence: (1) `supabase db push` — `20260824000200` remote
    filled, **0 pending** (pgdelta cert trace alongside `Finished`, harmless, §7.30). (2) **No grant dump needed** —
    `set_class_terms` + `disable_coach` are same-signature `CREATE OR REPLACE` (grants persist, §11.32); the migration
    has NO `GRANT`/`REVOKE` and no new object. (3) **No app/engine deploy** — the apps already read `location_id` +
    `locations(name/address)` and `core.ts` never read location, so the migration was the ONLY prod step (the
    "apps LAST" rule is moot with no app change). Verified pre-deploy: `supabase test db` 1442, Deno 236×2, full
    `check-fixture-roundtrip` (both passes), CI green. **One-way contract** — recovery is re-expand from the entity,
    not a DOWN. **Dormant on prod:** one location.

44. **Deploy record (2026-08-28): Wave C S-pool Pieces 1–3 — migration FIRST, apps to `main` LAST (§7.60 honoured).**
    (Wave C S-pool, `docs/plans/archive/WAVE_C_SPOOL_PLAN.md`; §8.91.) Backend: `20260827000100_reassign_student_tenant_
    loose_ends.sql` — one **same-signature** `CREATE OR REPLACE` of `reassign_student_tenant(uuid,uuid)` (clears
    `level_id`, writes each parent's `parent_tenants` membership). Apps: scoped DB search + the move-student credit
    dialog (7 admin pages + 3 new lib/component files). Sequence: (1) `supabase db push` — `20260827000100` remote
    filled, **0 pending** (pgdelta cert trace alongside `Finished`, harmless, §7.30 — seen ~6× now). (2) **No grant
    dump** — same-signature `CREATE OR REPLACE`, ACLs persist, no new object/privilege (§11.32 pattern). (3) **Apps
    to `main` LAST** — `git push …:main` (fast-forward), Vercel rebuilt both. **Verified the deploy CARRIES the change,
    not just a 200** (§7.31): grepped the served admin bundles — `students` chunk has `Search parent name`/`Refine
    your search`, `platform` chunk has `Credit stays with the old business`/`Move anyway`/`Could not search families`.
    ⚠ curl the chunk with `--compressed`, encode the `(admin)` parens as `%28admin%29`, and pipe to grep (a JS chunk
    holds NUL bytes that truncate a bash `$( )` capture). CI green. **Rollback:** committed DOWN restores the prior
    RPC body (`supabase/rollback/20260827000100_..._DOWN.sql`) — but re-introduces the levelled-student bug, so only
    for the membership logic. **Dormant on prod:** no cross-business move has fired the new arms yet (§8.91).

45. **Deploy record (2026-08-28): Wave C Piece 4 — swim-skill grading — migration FIRST (grant dump), apps LAST.**
    (Wave C S-pool, `docs/plans/archive/WAVE_C_SPOOL_PLAN.md`; §8.92.) Backend: `20260828000100_swim_skill_progress.sql` —
    NEW tables `skill_grade_levels` + `student_skill_progress` (RLS + grants + a cross-tenant trigger + a seed
    trigger on `tenants`) and a **DROP+CREATE** of `merge_students` (its cascade tripwire fired — the new CASCADE FK;
    §7.46 shape). Apps: coach grade screen + parent grades + admin scale editor. Sequence: (1) `supabase db push` —
    `20260828000100` remote filled, **0 pending** (pgdelta cert trace alongside `Finished`, harmless, §7.30). (2)
    **Grant dump TAKEN** — new objects/privileges, so `supabase db dump --linked` (§7.39/§11.7): no `anon` anywhere,
    both tables `authenticated`+`service_role`, `merge_students`→`authenticated`, the two trigger functions `REVOKE
    ALL FROM PUBLIC` with no client grant (correct — triggers fire as owner). (3) **Apps to `main` LAST** — `git push
    …:main` (fast-forward `9f38416..d0fb3b0`), Vercel rebuilt both. **Verified the deploy CARRIES the change** (§7.31):
    the served `swimsync.sg` app bundle has `Tap to grade` (found attempt 1 — Vercel build beat the poll). CI green.
    **Rollback:** committed + **rehearsed** DOWN (`supabase/rollback/20260828000100_..._DOWN.sql`, UP→DOWN→`student_
    merge` 20/20 on the restored body→UP), restores the prior `merge_students` body; dropping the tables discards
    grades, which is the correct meaning of rolling this back. **Dormant on prod:** no child graded yet (§8.92).

46. **Deploy record (2026-08-29): grading becomes ADMIN-ONLY + the Assessment tab — migration FIRST, apps LAST.**
    (`docs/plans/archive/GRADING_ADMIN_ONLY_PLAN.md`; §8.93.) Backend: `20260829000100_grading_admin_only.sql` — a
    **DROP+CREATE of one POLICY** (`student_skill_progress_write` loses its `coach_serves_student` arm) plus a
    **same-signature `CREATE OR REPLACE`** of `enforce_skill_progress_tenant()` (the `graded_at` stamp condition).
    Apps: coach grade screen → read-only; new admin `/assessment` index + `[classId]` grid; Students drawer.
    **Committed in THREE pieces on purpose** so the migration commit (`5c79e43`, no app files) could reach `main`
    and prod before the app commits did — the cleanest form of §7.60 yet used here.
    Sequence: (1) `git push origin 5c79e43:main` — migration commit only; Vercel rebuilt identical app code.
    (2) `supabase db push` — `20260829000100` remote filled, **0 pending** (pgdelta cert trace alongside
    `Finished`, harmless, §7.30 — ~7× now). (3) **Grant dump TAKEN even though none was strictly required** —
    `supabase db dump --linked` confirmed the prod policy really reads `can_admin_tenant("tenant_id")` with **no**
    coach arm, the trigger body carries the new contrapositive condition, `REVOKE ALL ON FUNCTION
    enforce_skill_progress_tenant() FROM PUBLIC`, and `student_skill_progress` grants are **unchanged**
    (`authenticated` SELECT/INSERT/DELETE/UPDATE + `service_role` ALL). **A policy carries no ACL**, so this was
    not a §11.32 "same-signature" argument — it is the stronger one, and the dump is what turned "should be
    unchanged" into "is unchanged". (4) **Apps to `main` LAST** — `git push …:main` (fast-forward
    `5c79e43..3d413ce`).
    ⚠ **Verifying an App-Router route needed a NEW technique — the old one silently proves nothing.** The
    admin panel client-side-auth-gates every page, so `/assessment` serves a ~10 KB shell with **none** of the
    page's strings in the HTML, and the chunks the shell references do not include the route's own code. A
    login-page bundle grep (the §11.45 method) therefore finds nothing and looks like a failed deploy. **The
    working method:** `curl -H "RSC: 1" <route>` returns the flight payload, which names
    `static/chunks/app/(admin)/assessment/page-<hash>.js`; fetch that and grep it. Confirmed `Assessing since`,
    `Grade each child against`, `need a level`, and the sidebar's `Assessment`/`/assessment` in
    `app/(admin)/layout-<hash>.js`. Route existence was corroborated 200-vs-404 against `/not-a-real-page`.
    The Expo app gave the stronger **two-sided** proof: `Grades are set by an admin` **present** and both
    `Tap to grade` / `Tap a skill to cycle` **absent** — a new string alone cannot show the old path is gone.
    **Rollback:** committed + **rehearsed** DOWN (`supabase/rollback/20260829000100_..._DOWN.sql`) —
    UP→DOWN→UP with `pg_get_functiondef()` and the policy expression **byte-identical** both ways, and the suite
    RED (6 assertions) under the rolled-back schema, green again after. Touches no data. **Precondition that was
    checked, not assumed:** `SELECT count(*) FROM student_skill_progress` on prod returned **0**, which is what
    makes the narrowing and the `graded_by` re-attribution lossless. ~~**Dormant on prod:** still no child graded.~~
    **No longer dormant, same day** — exercised on prod 2026-08-29 (§8.94, the plan's §11): two children graded,
    four of five arms confirmed on real data. A copy fix (`ccb60be`) followed as an app-only push, no backend.

47. **Deploy record (2026-09-22): Billing months + the run log — migration FIRST, engine, then apps LAST (§7.60
    honoured).** (1) `20260922000100_billing_runs` → `main` (`acbe0fe`) → `supabase db push`; `migration list
    --linked` **158/158, 0 pending**; remote grant dump: `GRANT SELECT … TO authenticated`, `GRANT SELECT,INSERT …
    TO service_role`, nothing to anon (§7.255). (2) `supabase functions deploy generate-invoices` **v27 → v28**;
    the downloaded bundle carries `runLog.ts` / `NON_ATTEMPT_STATUSES`. (3) **Prod smoke = the real August close**:
    the owner settled the unclaimed child and generated twice; `billing_runs` held exactly the two rows (open →
    sealed), and August sealed 22 Sep 23:58. It exposed §7.259 (a "0 invoices" label) — fixed before the app push.
    (4) apps → `main` (`6c0a5ab`); the `/invoices` chunks carry `Closed on` and the RISK 6 copy, `/dashboard`'s
    carry `billing-alert`. **Verified by the owner in the live UI on 2026-09-23:** the card reads *Aug 2026 ·
    Closed on 22 Sep* — the §7.259 fix, on real data. CI went red once on §7.260 (the midnight test) and was green on re-run.
    **Reading prod without a dump:** `scripts/prod-query-ro.sh "<one statement>"` (2026-10-05) — returns JSON (the
    last statement's rows only), far cheaper than §8.107's offline data dump. *(Corrected 2026-10-05: this line
    once called raw `supabase db query --linked` read-only. **It is not** — it ran a production `UPDATE`, #62. The
    wrapper wraps the query in `SET TRANSACTION READ ONLY`; why not the session-level form is in its header.)* **Rollback cover:** `supabase/rollback/20260922000100_billing_runs_DOWN.sql`, rehearsed; roll back
    apps + engine first (the engine's write is best-effort, the card's read is not).

48. **Deploy record (2026-09-24): App L-F/G/H + the app fence — APP-ONLY.** `/deploy` classified it: 0
    `supabase/` paths in 21 commits, `migration list --linked` 0 pending, so no backend gate. Before the push:
    the full local sweep 52/52 (two reds green solo). `git push refactor/app-lite-fgh:main` fast-forward
    `f87405e..d7eeeea`; both Vercel builds green; swimsync.sg's entry bundle changed `b4bb734b…` → `aee451a3…` in
    90 s and carries the new hook names (a refactor has no new user-visible string — the bundle hash + symbol grep
    is the check); live `/login`, `/welcome`, `/package/<bad>`, `/invoice/<bad>` rendered with 0 page errors; CI
    `35967311672` green. Nightly `35967782324` dispatched on `d7eeeea`.

49. **Deploy record (2026-09-24): engine run day + the cancelled-lesson notice + four new drivers — three units,
    ONE nightly.** 0 migrations (`migration list --linked` 0 pending). **Engine FIRST from `main`, not the
    branch** (a branch deploy that outlives its merge is reverted by the next deploy from `main`): `cece22f`
    fast-forwarded, then `supabase functions deploy generate-invoices` from that checkout — v28 → **v29**;
    `supabase functions download` showed 0 `eq("key", "invoice_run_day")` and `tenant_unreadable` in `core.ts` +
    `email.ts`. **No auto-mode call against prod** (day 24 is past every run day — a probe could really bill).
    Prod a no-op: all 3 tenants and the global key = 7, cron off. Apps: `3ff558a` (drivers), `cece22f` (admin
    comment), `c990a7f` (the notice fix) — Vercel on `c990a7f` for both; CI green on all three. Nightly
    `36006182210` on `c990a7f` gates the bundle.

50. **Deploy record (2026-09-25): ten branches, APPS-ONLY, one gate.** 0 migrations, 0 functions. Gate: nightly
    `36006182210` attempt 2 green (56/56, re-run at the user's request after attempt 1's `db reset` crash + an
    `app-auth` step-4 red). Pushed in order — docs, 3 driver fixes, pgTAP, 3 admin, 2 coach app (`de9ef41` →
    `75aaa82`) — each rebased on the moving `main`, its own suites re-run on the merged tree, then
    fast-forward-only. CI green on all ten; Vercel success on `75aaa82` for both apps. **Proof:** the Expo bundle
    carries `["schedule","classes","pay","settings"]` (the last commit's; absent from `39497f3`'s source — the
    greeting string was already live from an intermediate deploy, §7.271); the admin, whose routes can't be
    grepped, by the user opening Packages and seeing the new *running low* card. Next nightly on `75aaa82` is the
    driver-level gate.

51. **Deploy record (2026-09-25): two app fixes, then one data-only contract migration.** (1) `e011a9c`
    (admin, running-low save-on-leave) and `08685c2` (app, signed-out `/register`) → `main`, apps-only, 0
    pending; CI + both Vercel builds green on each. Proof for `08685c2`: live `swimsync.sg/register` and
    `/forgot-password` rendered *Create Account* / *Reset Password* signed out, URL unchanged (a real browser —
    no new string to grep). (2) `20260925000100_drop_app_settings_invoice_run_day` → `main` (`f60ed8d`) →
    `supabase db push`; `migration list --linked` **159/159, 0 pending**; `supabase db query --linked` shows
    `app_settings` holding only `auto_invoice_enabled` + `invoice_block_notified`. Precondition checked, not
    assumed: the DEPLOYED engine (v29, `functions download`) reads only `tenants.invoice_run_day`. No grants
    touched → no dump. Rollback: `supabase/rollback/20260925000100_…_DOWN.sql`, rehearsed (test red/green/red/green).

52. **Deploy record (2026-09-25, late): one data-only contract migration, then a drivers/CI-only push.**
    Nightly gate §7.1 overridden by the user (neither unit touches app code). (1) `20260925000200_drop_app_settings_auto_invoice_enabled`
    → `supabase db push` → `migration list --linked` **160/160, 0 pending**; prod `app_settings` now holds only
    `invoice_block_notified`. Preconditions: DEPLOYED engine v29 and prod `pg_proc` bodies read no global key.
    Prod held `false` → the DOWN restores `false` (§7.93). Then `152b142` → `main`. (2) `c81b32f` (drivers + CI
    guard) rebased and → `main`. CI green on both; no app diff, so no bundle grep.
53. **Deploy record (2026-09-26): a drivers-only push, then one app fix.** 0 migrations, 0 functions. Nightly gate
    §7.1 overridden by the user. (1) `954e82f` (`verify-app-money` C2) → `main`. (2) `56fbf81` (`showAuthScreen`,
    §7.274) rebased onto it, both drivers re-run on the merged tree (27/27, 29/29) → `main`. Vercel app+admin
    `success` on `56fbf81`, CI green; live `swimsync.sg` entry bundle contains `.replace("/(auth)","")`, absent
    from `8f34881`'s source (§7.271).
54. **Deploy record (2026-09-26): two app fixes and a docs push.** 0 migrations, 0 functions; the §7.1 gate was
    CLEARED by the green nightly `36200015882` on `64f838e`. `e55038a` (`isPublicPage` segment boundary), `a5585cc`
    (BACKLOG), `7f969cb` (NativeWind `darkMode: "class"`, §7.275) → `main`, CI green on all three. Live
    `swimsync.sg` CSS holds `--css-interop-darkMode:class dark` (§7.271: checked on the last commit).

55. **Deploy record (2026-09-27): one EXPAND migration, then 17 commits of app/tests/docs.** 1 migration, 0 functions;
    the §7.1 gate CLEARED by nightly `36276724651` (67/67) on `9732951`. `53b584f` (`20260926000100`, admin reads a
    member parent's name) → `main`, then `db push`; `migration list --linked` 0 pending (161/161); remote grant dump:
    `tenant_admin_has_member` REVOKEd from PUBLIC, granted to `authenticated` + `service_role` only, no `anon`; both
    prod policies carry the arm. Rollback rehearsed first (DOWN → policies byte-identical → UP). Then `d8e1c05` →
    `main` (run-day refusal fix, driver/pgTAP/tooling, component tests, ledger docs); CI green on both pushes. Live
    admin Invoices chunk holds `id:"run-day-message"` + "Not saved — the run day is still".
    - **Rerunning the suites on the COMBINED tree caught a typecheck break** the separate branches hid: a test
      written against `main` lacked a prop another branch made required. §7.1's "the merged tree is not your tree".

56. **Deploy record (2026-09-27): SECURITY — staff accounts by invitation only (+ the dormant email-claim schema).**
    2 migrations, 0 functions; the §7.1 gate OVERRIDDEN by the user for a live privilege escalation (§7.289).
    `db push` applied `20260927000100` (email claim, dormant) + `20260927000200` (staff_invitations,
    handle_new_user); `migration list --linked` 0 pending (163/163). Remote grant dump: `staff_invitations` granted
    to `service_role` only, no `anon` on any new function; the fixed body is live. Then `18816d2` (the three
    staff-creating routes mint invitations) → `main`; Vercel both `success`; CI green incl. the new HTTP step.
    NOT probed on prod (a sign-up would create a real account); no audit of prior escalation (user declined).
57. **Deploy record (2026-09-27): crash-safe email claim (lane 2, worktree `email-claim`).** 0 migrations (landed in
    #56), 2 functions deployed FROM THE WORKTREE (root still held old code): `generate-invoices` v30
    (`--workdir .claude/worktrees/email-claim --project-ref …`, `--no-verify-jwt` kept), `credit-note-emails` v3
    (verify_jwt kept true); downloaded bundles hold `claim_invoice_email` / `claim_credit_note_email`. Then `7d6c979`
    → `main`; Vercel `success`; live credit-notes chunk holds "May have been sent". Gate overridden by the user.
58. **Deploy record (2026-09-27): Roles & permissions (A–D + edge + apps).** 4 migrations, 3 functions; gate
    overridden by the user. `db push` `20260927000300`–`000600`; 167/167, 0 pending; remote grant dump: no `anon`
    on any new object, internal helpers (`role_is_within`, `set_role_grid`, `seed_standard_roles`) granted to no
    client role, `tenant_roles` / `tenant_role_permissions` SELECT-only to `authenticated` + `service_role`.
    Functions from `feat/roles-app`: `generate-invoices` v31, `credit-note-emails` v4, `package-emails` v4 (bundle
    greps: `blockedNoticeRecipients`, `has_admin_area`, `packagesAdmin`; verify_jwt unchanged). Then `b487524` →
    `main`; Vercel both `success`, CI green; live admin chunks hold the Roles page and "Your role doesn't"; the live
    app entry bundle calls `has_admin_area`. Not verified by a real co-admin login on prod.
59. **Deploy record (2026-09-27): package revenue + in-app refunds (Wave 2).** 2 migrations, 0 functions. `db push`
    `20260928000100` then `…0200`, each landed on `main` first; 169/169, 0 pending; remote ACLs: `accounting_summary`,
    `record_package_refund`, `reverse_package_refund` EXECUTE to `authenticated` only (one of each);
    `package_refunds` RLS on, SELECT-only to `authenticated`, full to `service_role`. Rollbacks rehearsed (U2's
    refuses while refunds exist). Apps `96fa216` → `main` after nightly `36313394669` read GREEN (68/68); live admin
    chunks hold "Record refund", the new Cancel copy, "Packages sold (paid this month)", "Package refunds (paid out
    this month)". **Prod data correction, same day:** Little Orcas's PKG-2026-0001 was an owner's TEST (confirmed
    and cancelled 16 Sep, no money) — its `confirmed_at`/`confirmed_by` cleared by the user in the SQL Editor, with
    an `audit_log` row `package_marked_unpaid` (actor Site Admin) holding the old values and the reason; it now
    counts in no month. PKG-2026-0002 (S$700) is a real sale and untouched.
60. **Deploy record (2026-10-04): Set all keeps a public-holiday void (+ attendance save tests).** App only — 0
    migrations, 0 functions, so no backend gate (a decision, not an omission). `40d590a..eac50f1` → `main`
    (`d45e84d` the fix in `SwimSyncApp/lib/attendanceBulk.ts`; `8f754ec`, `eac50f1` tests only) after nightly
    `37159576387` read GREEN (69/69). Full jest 58/642 + tsc on the pushed tree; Vercel both `success`; CI green.
    The fix has no new visible string, so the proof is the CODE SHAPE: the live swimsync.sg entry bundle's
    `applyBulkStatus` now begins `Object.assign({},n)` (the old body began `{}`). Not verified by a coach on prod.
61. **Deploy record (2026-10-05): admin lesson page prev/next + Classes sorts by Time.** App only — 0 migrations,
    0 functions, so no backend gate. Two pushes to `main`: `87ebce8` (Classes table default sort `title` →
    `start_time`; live chunk `app/(admin)/classes/page-*.js` holds `key:"start_time"`) and `6da66e6` (the prev/next
    strip + `LessonBody` remount key; live chunk `app/(admin)/lessons/[classId]/[date]/page-*.js` holds "You have
    unsaved marks"). Admin vitest 104/998 + tsc on the pushed tree; CI green on both; Vercel admin `success`. The
    nightly was NOT waited on or dispatched — the next scheduled one is the first to run `verify-admin-lesson-nav`.

62. **Production data fix (2026-10-05): one enrolment backdated — no deploy.** A new child swam Sun 04 Oct but was
    added to their class on 05 Oct, so 04 Oct was unmarkable. On the owner's instruction, one row of
    `student_class_enrolments` was moved to 04 Oct 12:00 SGT, matched on student + class + the old timestamp
    (`RETURNING` showed 1 row). The owner then marked the lesson (verified read-only). October is unbilled, so nothing
    sealed was touched. Enrolments have no audit trigger — **this entry is the only record**. Why SQL: BACKLOG
    *Choose a start date when adding a child to a class*. Local `.claude/settings.local.json` now allows
    `scripts/prod-query-ro.sh` and ASKS before any raw `supabase db query --linked`.

63. **Deploy record (2026-10-05): the child profile's Balances card shows the child's business only (D5).** App only —
    0 migrations, 0 functions. `5ce45bc` pushed to `main` (Wave 3 lane 2; its other six pushes were four test-only and two docs-only).
    **The nightly gate was WAIVED by the user** — nothing dispatched; the next scheduled nightly is the first over
    #61 and #63 together. Prod read-only counts first (`scripts/prod-query-ro.sh`, user-approved): parents with
    balances / outstanding / children at >1 business = 0 / 0 / 0, outstanding invoices 0, credit rows 0 — so no
    visible change today. Served bundle: `parent_tenant_balances.tenant_id` 0 hits in `entry-f9f93451…` → 1 in
    `entry-bc4c10fb…` (re-checked from the root session); Vercel Production SHA = `5ce45bc`. The owner opened a live
    child profile: Balances S$0.00 / S$0.00, coverage line intact.

64. **Deploy record (2026-10-05): migration `20261005000100` — enrolment start date (Wave 4 lane 1).** Backend only,
    ahead of its app (#67). Adds `set_enrolment_start` / `enrolment_start_bounds` / internal `enrolment_start_at`;
    `add_unclaimed_student` gains a trailing `p_starts_on` (old 9-arg signature DROPPED first — §7.124 — and prod's
    body diffed identical to local before the push, §7.40); email-claim COMMENTs corrected. `migration list --linked`
    0 pending; prod `has_function_privilege`: anon EXECUTE false on all four, authenticated true on the three client
    functions, false on the helper; one `add_unclaimed_student`. Rollback (`supabase/rollback/…_DOWN.sql`, APPS FIRST)
    rehearsed locally.

65. **Deploy record (2026-10-05): migration `20261005000200` `class_coach_terms` + the who-taught readers (`ccc0e4a`).**
    A Front-desk co-admin (pricing none) saw no teaching coach anywhere (§7.318). Migration pushed, 0 pending, anon
    EXECUTE false; then the app: Calendar, lesson page + nav strip, Attendance Coach column switched. **Nightly gate
    WAIVED by the user.** Served bundle: `class_coach_terms` in chunk `9532-fd4698ab…` ~2 min after the push.

66. **Deploy record (2026-10-06): `generate-invoices` v32 — earliest enrolment as an SGT date (§7.7).** Engine only
    (`41d9676`). Deno 282 green twice. Verified by `supabase functions download`: `earliestEnrolmentDate` in core.ts /
    orderingGuard.ts / dates.ts, no raw `enrolled_at` slice left. No billing-visible change expected (the wrong date
    only widened a scan window by a day).

67. **Deploy record (2026-10-06): *Starts on* + *Change start date* (`91627f0`, `0b3cb65`).** App only; its backend is
    #64 (0 pending at push). **Nightly gate WAIVED by the user.** vitest 1062; `verify-enrolment-start` 10/10 and
    `verify-front-desk-role` 11/11 against the build. Served bundle: "Change start date" in
    `app/(admin)/classes/page-505475fe…`.

68. **Deploy record (2026-10-06): `package-emails` — referral reward *Valid until* is the SGT date (`aec2076`).**
    Function only. Was `String(expires_at).slice(0, 10)` (§7.7). Verified by download: `sgDateOfStamp` present; the
    only remaining slice text is the explanatory comment.

69. **Deploy record (2026-10-06): Wave 6 migration A `20261006000100` (`d3c64c2`) — expand only, switch OFF.**
    `migration list --linked` remote filled; remote grant read: no `anon` EXECUTE on any new function,
    `authenticated` only on `package_backlog_preview`, `draw_package_backlog`, `package_usage`,
    `package_month_funding`; switch 0/3. Rollback rehearsed byte-identical (`supabase/rollback/…_a_DOWN.sql`).
70. **Deploy record (2026-10-06): `generate-invoices` v33 (`ddb7fec`) — bills only ad-hoc lessons when the switch
    is on; fails closed (`package_mode_unreadable`).** `functions list` → 33; downloaded code contains
    `package_mode_unreadable`. Identical to v32 while the switch is off.
71. **Deploy record (2026-10-06): Apps-1 (`d60e89e`, lane 2) — the PK001 guard message, both apps.** Shipped BEFORE
    B (plan RISK 2). Bundle grep "A family package can't cover an earlier unmarked lesson" found in both.
72. **Deploy record (2026-10-06): Wave 6 migration B `20261006000200` (`a714180`) — SWITCH ON + backfill.** Pre-read
    shown to the user (Little Orcas package: S$700, 8 eligible lessons; nothing in flight). Before the push, the
    user had Brayden Ong unlinked from the Ang parent on prod (one `parent_students` row) so the "2 Siblings"
    package would not pay for him. Push NOTICE "8 lesson(s) drawn"; post-read stored = live = S$420, 8 live
    draws, 0 both invoiced and drawn, switch 3/3, default true. **The rollback window closes at the first seal of a
    month containing draws** (`supabase/rollback/…_b_DOWN.sql` refuses then).
73. **Deploy record (2026-10-06): Apps-2 + driver (`0ef1e89`, lane 2) — backdated dialog, *Nothing to bill*, usage
    list.** After B, same day. Bundle grep (method proven on existing strings first): app "Show lessons used",
    admin "Nothing to bill" and "Draw from package", each in a new chunk hash. CI green.
74. **Deploy record (2026-10-06): Wave 7 M1 `20261006000300` (`f072685`) — the injectable clock.** Pre-reads:
    `private` schema absent, `authenticator` exposes no extra schema, prod md5 = local for `today_sg` /
    `session_window_start`. Post: 0 pending; `private.clock_override_enabled` **empty** (seed never runs on prod — and
    **never insert into it on prod**: lock 1 is the empty table); `app_now()` = `now()`; `app_today()` = SGT date;
    `anon` holds neither; no API role holds anything on the flag table; prod md5 = local after. Grant dump: only
    `authenticated`/`service_role` EXECUTE on `app_now`/`app_today`. Rollback rehearsed in BEGIN…ROLLBACK
    (`supabase/rollback/…_app_clock_DOWN.sql`, never drops the clock layer — §7.335).
75. **Deploy record (2026-10-06): Wave 7 M2 `20261006000400` (`64b678a`) — 9 DECIDE functions on `app_now()`.**
    Prod md5 = local before (9/9) and after (9/9); same gate; no privilege change.
76. **Deploy record (2026-10-06): Wave 7 M3 `20261006000500` (`d93d9c0`) — STAMP-FEEDS + `DEFAULT app_now()` on
    `student_class_enrolments.enrolled_at`, `parent_packages.requested_at`.** Pre-read: every role with INSERT/UPDATE
    on those tables holds `app_now()` (prod, empty result). Post: md5 7/7 = local; defaults read `app_now()`. Final
    grant dump: no grant line changed since M1 except the two clock functions. No app or engine change rode any
    Wave 7 push (path diff empty each time); prod behaviour is identical by construction (`app_now()` = `now()`).

77. **Deploy record (2026-10-06): Wave 8 `20261006000600_coach_sees_past_pupils` (`fffa342`) — ADD-only RLS widening
    (Bug ledger #2).** New `coach_taught_student()` + one OR arm on `students_select` (ALTER POLICY). Rollback rehearsed
    locally first (DOWN restored the policy byte-identical, the new pgTAP file went red again, UP re-applied).
    `db push` → `migration list --linked` 177/0 pending; remote dump: `coach_taught_student` EXECUTE for authenticated +
    service_role only, no `anon`; prod policy carries the new arm (read-only query). The regenerated
    `database.types.ts` rode the same commit (CLAUDE.md rule); the app side shipped after.
78. **Wave 8 app pushes (2026-10-06, `5e0fa74` … `6f24eea`) — no backend.** First the Supabase CLI pin (2.119.0) alone, CI
    green, then F0 and ~40 per-folder commits; every `types(wave8)` commit proven runtime-identical in CI. `fix(wave8)`
    pushes verified by served bundle: the admin `/holidays` chunk carries the new NO_TENANT message. Vercel app build
    failed once at `6f24eea` (transient; the next commit, same app code, built green).
79. **Deploy record (2026-10-09): `20261009000100_sept_date_labels` (`58b532c`) → 3 edge functions → apps.** ADD-only
    helper `sg_date_label` + 13 bodies re-made from `pg_get_functiondef` with `'Mon'` calls renamed. Rollback rehearsed
    (DOWN 13/13 byte-identical to the pre-migration bodies, UP 13/13, pgTAP green). The user ran the `main` push and
    `db push` (auto mode refuses a prod deploy); `migration list --linked` 0 pending; prod `proacl` authenticated only,
    `anon` no EXECUTE (read-only catalog query). Functions deployed one at a time: generate-invoices v34,
    package-emails v6, credit-note-emails v5 — downloaded source greps `"Sept"`. Apps `fe33d5f`, `32a6ad0`, `0bd161a`,
    `4f29867`; Expo bundle carries the new guard regex and month list. **CI went red on `main` from `58b532c` (G2,
    §7.354) after prod already had it** — fixed by `bf1b406`, CI green. Admin `/packages` page chunk greps *Check marked
    lessons* / *Nothing to draw…* (1 each; new strings).

80. **Deploy record (2026-10-09): `20261009000200_api_clock_pin` (`75a8b14`) → prod; engine source `ba620c3` on `main`,
    NOT deployed.** `app_now()` re-bodied from `pg_get_functiondef` (BEFORE md5 `6b0147dc…`, local = prod) with three
    edits; new private table, no grants. Rollback rehearsed (DOWN byte-identical to BEFORE, pre-migration pgTAP green
    under it, UP re-applied). Every repo-invariants step run locally first (§7.354). The user ran `db push` (auto mode
    refuses a prod deploy). Prod probes: md5 `679d6cd1…` = local, owner/ACL/volatility/secdef/config unchanged, 0 API
    rows, 0 lock-1 rows, service_role EXECUTE, `app_now()` within 1 s of `now()`; `migration list --linked` 0 pending;
    remote grant dump: no grant on `private.clock_api_pin_enabled`. The engine followed on 2026-10-10 (#81).

81. **Deploy record (2026-10-10): `generate-invoices` v34 → v35 (`ba620c3`, main @ `5808dd8`) — the engine reads
    `app_now()` over RPC (`clock.ts`).** Deployed BEFORE Little Orcas' Sep 2026 run, by the user's explicit call
    ("deploy after the nightly") — the plan's step-4 gate allows it. Gates held: nightly `38003471836` green on
    `5808dd8`; prod `billing_runs` had no run in the last 15 min (latest 2026-10-05); no `cron.job` on prod. The user
    ran `functions deploy` (auto mode refuses). Proof: `functions list` v35; downloaded source carries `clock.ts`
    (*could not read the database clock*) and `withDbNow` in `index.ts`. **DORMANT:** not yet exercised on prod — proof
    is the next real Generate (Little Orcas Sep 2026): `billing_runs` after 2026-10-10 01:05 UTC with no
    `status = 'error'`, logs without *could not read the database clock*. Any failure → rollback first: revert
    `ba620c3` on a branch → `functions deploy generate-invoices` → `functions list`. ⛔ Never press Generate to prove it.
    **Exercised (read 2026-10-12, `prod-query-ro.sh`):** Little Orcas' two Sep 2026 runs on v35 (10 Oct 16:18 UTC open
    on 52 unclaimed; 11 Oct 19:49 UTC sealed) — neither has an error, nor does any run since 2026-10-01. The function logs
    were NOT read (the read-only script reaches the DB only).

82. **Deploy record (2026-10-11): `20261010000100_single_child_packages` → prod (`supabase db push`, run by the session
    on the user's instruction), then `4476fd9` (migration + types) and `9cb03f8` (apps) to `main`, in that order.** Step 0
    before writing: 21 function md5s prod = local; re-read just before the push — unchanged. Rollback rehearsed (DOWN →
    all 21 bodies/ACLs byte-identical to Step 0, RISK 5 snapshot taken under it, `db reset` back to UP); both rollbacks
    refuse with their own preflight while one-child rows are held. Prod after: `migration list --linked` 0 pending; 25
    touched functions md5 = local; 0 one-child products / packages; Little Orcas Σ `value_remaining` 700.00 before and
    after; one `pg_proc` row each for `create_package_offer` / `suggest_package_start`; `package_candidates_for` ran on
    the Ang family's latest lesson (already drawn from PKG-2026-0002 → empty, no error). Grants (live `has_function_privilege`
    + remote dump agree): anon and PUBLIC on none; `authenticated` on the seven RPCs/helpers; matcher internals owner-only.
    Bundle greps: admin "Who can use it", app "Which child is this for?" (the probe first validated on strings the old
    build had). Vercel built serially (~15 min for the third push). CI `38068772597` green. No product flipped; no Generate.

83. **Deploy record (2026-10-11/12): UI restyle Phase 0 — logo 2a (`9edfee4`) then DESIGN.md tokens (`f5609d4`), app-only,
    two pushes by the user (auto mode refuses a push to `main`).** Gate: nightly `38091614860` green on `f60e917` before
    the logo; nightly `38182159846` green on `9edfee4` before the tokens. Proof, logo: the served admin login chunk
    carries the new mark path `M6 32Q13 21`; live `favicon.ico`, `icon.png`, `apple-touch-icon.png` and the app's
    `logo-mark` asset are byte-identical to the committed rasters. Tokens: no bundle string to grep by design — the
    compiled CSS of both apps was proven byte-identical before the push; Vercel green on both. CI `38124385958` green
    (logo).

84. **Deploy RULE (2026-10-12): a VISUAL-ONLY restyle lands without waiting for the next nightly** (user's decision D3,
    `docs/plans/UI_RESTYLE_PLAN.md` §6; HANDOVER §9 GATE carries the exception). Visual-only =
    `scripts/check-visual-only.sh origin/main <branch>` prints `VISUAL-ONLY`, or every match it lists is explained by
    one line in the commit message; the screen's `--only` drivers passed on that exact commit; not a P4 / Phase 4 step.
    The script advises, it does not block, and its never-visual list overrides the path list (§7.363). Each landing
    still greps the served bundle for a string only it adds (§7.31). **Rollback:** a red nightly attributed to a
    restyle → `git revert <sha>` + push in the same session unless the fix is a one-line string; a red freezes further
    restyle landings until triaged (TESTING §5). Anything not visual-only keeps the nightly gate.

85. **Deploy record (2026-10-12): UI restyle step 0.3 (`e97d14f`, docs + `check-visual-only.sh`), then coach Schedule
    restyle (`64ab076`) and its wording (`7445547`) — app-only, both landed under the #84 rule.** Each: CI green on the
    parent commit, `check-visual-only.sh` (3 explained lines → VISUAL-ONLY respectively), the 10 Schedule drivers
    `--only` green before and after with equal scores. Bundle greps on `swimsync.sg`: `Mark oldest lesson` (restyle),
    `Needs marking (` (wording) — both strings absent from the previous `main` (`git grep`). Three landings now await
    one nightly (the plan's cap). Pushes run by the user (auto mode refuses a push to `main` unless a deploy is asked
    for explicitly, e.g. `/deploy`).

86. **Deploy record (2026-10-12): UI restyle 1.1 Geist (`85230ee`, app + admin) then 1.2 tab bars (`1892d6a`, app) —
    two pushes via `/deploy`, on the user's explicit waiver of the nightly cap** (five restyle landings now await one
    nightly; plan §3). Neither is visual-only (P4). Before the push: invariants, both typechecks, app 750 / admin 1177
    tests, a production `next build`. Proof, Geist: the live app bundle carries `html [dir]{font-family:`; the admin
    CSS carries `--font-geist`; the font files return 200 `font/ttf` / `font/woff2`; on both live login pages the
    computed font is Geist with 400/500/600 loaded. Tab bars: the live app bundle carries
    `fontSize:12,lineHeight:16,fontWeight` (absent from the Geist bundle). **GitHub's Vercel commit status read
    `pending` for 12+ min after the new bundle was already served** — grep the bundle, never wait on the status.

87. **Deploy record (2026-10-13): UI restyle 1.3 → 2.8 — nine app/admin landings in one day.** 1.3 primitives
    (`84f7ea5`) and 1.4 status scale (`11f2cf3`) before the 03:17 nightly, verified green by `38331575542`; then 1.6
    admin shell (`a5ef3e2`, gate kept); then **on the user's waivers** 2.2 Mark attendance (`d0669dd`), 2.3 Classes
    (`fb096ef`) and 2.4–2.8 Roster / Grade / Pay / Settings / Change password (`2b73815`…`f53d55d`, one push). The user
    raised the three-landing cap "up to the completion of phase 2" and dispatched nightly `38360405197` on `f53d55d`
    to verify 1.6 + 2.2–2.8. Every push: CI repo invariants locally first, `--only` drivers before = after, CI green
    after. Proof per landing is the plan §3 ledger's "Bundle string grepped" cell. **A shell pipe of a 2 MB bundle into
    `grep -c` read empty in a polling loop** — download the bundle to a file and grep the file.

88. **Deploy record (2026-10-13): legacy package matcher removed — a CONTRACT, so engine first.** `generate-invoices`
    v35 → **v36** (`6632202`; deployed source downloaded: no `package_draw_at_marking` read, no matcher), THEN
    `20261013000100_remove_legacy_package_matcher` (`supabase db push`, run by the session on the user's "deploy"),
    THEN `706934f` to `main` (apps = regenerated types only). **v35 fails closed without the column** — the reverse of
    the usual migrations-first order. Before writing: 8 function md5s prod = local; all 3 tenants ON. Rollback rehearsed
    in one transaction (UP → DOWN → 8 bodies + ACLs byte-identical). Prod after: 0 pending; column gone; backfill +
    D9 guard functions gone; 6 rewritten bodies md5 = local; ACLs = local, no anon; `package_live_balances()` 1 row,
    live = stored. CI `38373848395` green; both sites 200 (no bundle string — types compile to identical JS). No Generate.

89. **Deploy record (2026-10-13): UI restyle Phase 3 — the ten parent screens, one push.** App-only (no migration, no
    function; `migration list --linked` 0 pending), so no backend gate: `ui/parent-phase3` → `main` as `9f67aee` (3.1–3.10
    + a review fix + docs). The user raised the cap through Phase 3 and waived the gate for 3.6 / 3.10. Before the push:
    CI repo invariants locally; 24 parent drivers `--only` before (`fc2252d`) = after. Live bundle on swimsync.sg carried
    `No lessons are listed on this invoice` and `type:"date"` ~60 s after the push. Nightly `38397974946` (dispatched on
    the user's word) green, 74/74.

90. **Deploy record (2026-10-14): UI restyle Phase 4 — auth + public screens, one push.** App-only (no migration, no
    function; `migration list --linked` 0 pending, the app diff adds no `.rpc(`/`.select(`/`.from(`), so no backend gate:
    `ui/auth-phase4` → `main` as `1dd228c` (4.1–4.7 + the `role="alert"` fix + docs). Every Phase 4 step keeps the gate
    (P4); the user chose to build all seven and run one nightly. Before the push: CI repo invariants locally; 18 drivers
    `--only` before (`c5453ec`) = after. Live: swimsync.sg's bundle carried `Sign in to SwimSync` within ~3 min;
    admin.swimsync.sg's `/login` served `bg-ground` once its Vercel build finished (~12 min). Nightly `38430764913` dispatched on the user's word. Read green, 74/74.

91. **Deploy record (2026-10-14): UI restyle Phase 5 — the admin panel, one push.** App-only (the range touches nothing
    under `supabase/`; its one new `.rpc(` is the existing `tenant_unmarked_lesson_count`, already granted and already
    read by the Sidebar), so no backend gate: `ui/admin-phase5` → `main` as `bfa971d` (5.0–5.29 + close-out + review
    fixes + docs). The user dropped the planned three pushes and the local sweep: land it all, let the next nightly verify.
    Before the push: CI repo invariants locally; 19 billing drivers `--only` = nightly `38430764913`; admin vitest + both
    typechecks. Live: admin.swimsync.sg's bundle carried `Blocks billing`. User's prod hand-check passed; scheduled
    nightly `38483193929` (on `ffba544`) green, 74/74.
92. **Deploy record (2026-10-14): UI restyle Phase 6 — every email.** No migration (0 pending). Pre-deploy: per function,
    `git diff <last deploy sha> HEAD` = `email.ts` + its test only (generate-invoices since `6632202`, the two email
    functions since `58b532c`; `package-emails`' import `generate-invoices/dates.ts` unchanged); last `billing_runs` row
    2026-10-12, not the 1st–3rd. Functions one at a time: generate-invoices **v37**, credit-note-emails **v6**,
    package-emails **v7**; downloaded source greps `Geist,`, 0 `#0ea5e9` (§7.187 amended — download is type-stripped now).
    Then `ui/phase6-emails` → `main` as `ea0c253` (admin invite emails ride Vercel); CI `38519921286` green. Auth
    `recovery.html` by the user's DASHBOARD PASTE (no `config push`); `/auth/v1/settings` `mailer_autoconfirm: true`
    after it; the user completed a real prod reset. 13 rendered emails checked in Gmail; Outlook skipped (user).
93. **Deploy record (2026-10-14): UI restyle 7.1 — legacy palette retired.** App-only (no `supabase/` path), so no
    backend gate: `ui/phase7` → `main` as `d12210f`. Before: CI repo invariants locally; both typechecks; app 802/802,
    admin 1281/1281; `--only` app-auth 29/29, smoke-app 73/73, payment-collection 20/20, smoke-admin 64/64. Both Vercel
    builds green; swimsync.sg's entry bundle carries `bg-primary items-center justify-center` (the Logo tile). P4: the
    next nightly (or a user-approved full sweep) is its verdict. **Verdict: nightly 38548376173 green** (user-requested).

94. **Deploy record (2026-10-14): admin root font stops at 14px.** App-only: `ui/admin-scale-floor` → `main` as
    `41e48e8` (the 13px step at ≤1152px removed; user's call). Before: admin typecheck, vitest 1283/1283 (new floor
    test proven red), `--only` smoke-admin 64/64, invoice-controls 18/18; 26 admin pages at 1152px, 0 overflow. Live
    admin CSS has no `max-width:1152px` rule and keeps the 1280px one. CI green.
95. **Deploy record (2026-10-16): UI restyle leftovers + selected state, app-only.** `ui/restyle-leftovers-3` →
    `main` as `23621a3` + `1243ca4` (no migration, no function — no gate). Before: jest 822/822, 16 `--only` drivers
    green. Live `swimsync.sg` bundle (~3.5 min) carries "Choose the child's gender", `#166534` and no `#16a34a`. CI
    38774450334 green; nightly 38815783732 on `1243ca4` GREEN 74/74.
96. **Deploy record (2026-10-16): admins record gender — migration → admin.** `88e96db` to `main`, then `db push`
    `20261016000100` (0 pending; one `add_unclaimed_student`, `set_student_gender` new; anon EXECUTE false on both,
    `authenticated` only; prod md5 = local), then `da5a855` (admin). Live admin students chunk carries "Set gender
    (not recorded)" (~4.5 min). CI 38835989935 + 38836025203 green. First live use: the owner set Pranu + Aadi.
97. **Deploy record (2026-10-17): Students opens on Active, in class order — admin-only.** `656ede3` to `main` (no
    migration, no function — no gate; prod 0 pending). **Pushed WITHOUT a nightly covering `da5a855`, on the user's word**
    ("skip the nightly"). Before: vitest 1318/1318, 16 `--only` drivers green. Live admin students chunk carries
    `"All","Active","Inactive","Assigned","Unassigned"` and "Find them under the Inactive filter" (~4 min). CI 38931880969 green.
98. **Deploy record (2026-11-11): parent package Cancel asks first — app-only.** `17b570f` to `main` (no migration, no
    function — no gate; the §9 nightly gate allowed it, the previous app units being cleared). `app-money` 28/28. Live
    app bundle carries "Discard this package request". CI 43042318820 green.
99. **Deploy record (2026-11-11): Packages settings card to the page foot — admin, VISUAL-ONLY landing.**
    `53bdcbd` + `3adfced` (BACKLOG, separate commit so the range stays visual-only). `check-visual-only.sh` →
    VISUAL-ONLY; all 8 drivers that open `/packages` green on `53bdcbd`. Vercel success both apps. CI 43051135249 RED in
    *Engine tests (Deno)* — a CDN lock-file integrity miss, not the change (§7.385); the next runs green.
100. **Deploy record (2026-11-12): gender required server-side — migration → three app units, WITHOUT a nightly, on
    the user's word.** `ee56b9f` (migration + overrides comments) to `main`; `db push` run BY THE USER (the sandbox
    classifies it as a production deploy and refuses). Rollback rehearsed first (DOWN restored prod's md5s byte for
    byte). After: `20261111000100` remote, 0 pending; prod md5 `1eb62e5d…`/`48cbcf2a…` = local; anon EXECUTE false,
    `authenticated` true. Then `7803ca4` (Join tab), `c77fa55` (reset-password account), `90625d3` (package link),
    ONE push per command (chained pushes were rejected, cause unknown — `/deploy` step 3d). Before: on the combined tip
    app jest 831, admin vitest 1320, both typechecks, `smoke-app` 85, `admin-reset-password` 19, `app-money` 33. Live:
    app bundle carries "Sign in to choose another", `profile/join-tenant`, `tab=packages`; admin reset-password chunk
    carries `reset-account`. CI green on all four.
101. **Prod DATA change (2026-11-12): 4 Epic Swim test children deleted, Anya (Small) set to female — no code.**
    One guarded `DO` block (scratchpad `prod-cleanup-2026-11-12.sql`), run BY THE USER via `supabase db query --linked
    -f`. It refused unless the 4 ids were Epic Swim's and held ZERO history in all 11 child-referencing tables (FK census
    from `pg_constraint`); then 5 enrolments + 4 students deleted, Anya's NULL gender → `female`. Guard proven on local
    (refused, rolled back). After: 37 students, 20 with no gender (19 active Little Orcas + the duplicate below).
    **The INACTIVE Brayden Ong (`4c5460e9…`, Little Orcas) is NOT a disposable duplicate — do not delete it.** It holds
    the child's 6 + 13 Sep lessons and the sealed-September `written_off` settlement; the active record
    (`f09aad38…`) holds 20 Sep onward. Deleting it erases billed history in a sealed month; `merge_students` refuses
    (both have lessons, PRD *Duplicates that already exist*). Left inactive by recommendation; set its gender with the
    active one's.
102. **Prod DATA change (2026-11-12, later): Little Orcas genders + one-child products — no code.** One guarded `DO`
    block (scratchpad `prod-orcas-2026-11-12.sql`), run BY THE USER via `supabase db query --linked -f`, on the owner's
    reply. It refused unless all 20 children (tenant, exact name, active flag, gender NULL) and all 6 products (name,
    active, shared) matched the state read that day: 20 genders set (19 active + the inactive Brayden duplicate, M),
    the 5 active products → `single_child = true`, *10 Lesson Packages (2 Siblings)* retired (`is_active = false`).
    Proven on local against a mirror of the prod rows (pass, a drifted row refused, rolled back) — that run caught
    `gender` being enum `gender_type` (a text value needs `::gender_type`). **`db query --linked` does not relay
    `RAISE NOTICE`**: the success output is `rows: []`, so confirm with `scripts/prod-query-ro.sh`. After: **0 children
    without a gender on prod**, Little Orcas sells no shared product. PKG-2026-0002 (Ang, shared) untouched (D2) —
    still `active`, expired 2026-10-04 with S$350 / 10 lessons left; the owner has been asked extend-or-refund.
103. **Deploy record (2026-11-12): all 5 Edge Functions redeployed on `npm:@supabase/supabase-js@2.110.2` — no
    behaviour change.** `a4bf508` swapped every `esm.sh/@supabase/supabase-js@2` import (§7.385). Before: Deno suite
    306/306 twice; all 5 booted on the local edge runtime. Deployed one at a time: generate-invoices v38, package-emails
    v8, public-invoice v2, public-package v3, credit-note-emails v7 (prod may have run a newer 2.x from the floating
    `@2`; same major). Live: public-invoice / public-package `{"error":"not_found"}`, generate-invoices `Unauthorized`
    (own code). package-emails / credit-note-emails NOT exercised live — the gateway refuses the publishable key, so the
    first admin package offer or credit note is their first live call. 0 pending migrations; CI 43175192078 green, the
    next (43178301666) a Deno cache hit. `197c7da` (package-emails type-only fix) is NOT deployed — runtime identical.

104. **Deploy record (2026-11-12): invoice due dates + Overdue — migration → 2 functions → both apps, in order**
    (`docs/plans/archive/OVERDUE_INVOICES_PLAN.md`). Pre-flight (read-only): 0 October invoices, 0 UNSENT/RETRYABLE emails,
    `pg_cron` not installed (so `cron.job` does not exist — check `pg_extension`). **`20261112000100`** pushed after a
    `--dry-run` (a piped `yes` is refused by the sandbox as a blind apply); re-bodied `guard_tenant_columns` /
    `pin_invoice_public_fields` had prod md5 = local pre-change md5 (§7.336); DOWN rehearsed in a transaction (restores
    both md5s); 0 pending; remote grant dump exactly as planned, no anon; all 25 prod invoices backfilled to
    generated + 14. **public-invoice v2→v3** first (prod probe with a paid token: 200, `due_date` + `is_overdue:false`),
    then **generate-invoices v38→v39** ("Please pay by" — first live proof is October's first tenant, plan §3 step 4).
    Apps `047ab42` (from `1b5d3c8`, `56ca854`): live admin `invoices/page-*.js` carries "Change due date", the app
    `entry-*.js` "was due"; CI green. **Not done:** a prod Days-to-pay save (no admin login here; proven locally through
    the real PATCH by `verify-invoice-overdue`).

105. **Deploy record (2026-11-16): coach QR upload waits for its load (app only) + `scripts/watch-deploy.sh`.**
    `a3d2fd6` fixes the 2026-11-14 nightly red (§7.390): the Settings upload is disabled and reads "Loading…" until the
    coach's billing permission loads. No backend piece. Live `entry-*.js` on swimsync.sg carries
    `disabled:!j,label:j?…"Upload QR Code"` (it had no `disabled` before); Vercel both `success`; CI 43872162611 green.
    `93f4cd8` (tooling only — no deployed behaviour) is the first push watched by `scripts/watch-deploy.sh` under
    Monitor, which is now how `/deploy` Step 4 and `/commit-review` Step 5 confirm a push (§7.389).

106. **Deploy record (2026-11-17): billing engine batching + run duration. Migration → engine → main, in order**
    (`docs/plans/archive/BILLING_ENGINE_SPEED.md`). The day before (2026-11-16), the user moved both Vercel projects'
    function region **`iad1` → `sin1`** in the dashboard and redeployed. Every admin route answers `sin1::sin1::…`
    (§7.392); a first redeploy failed in `next/font` once, and the retry passed. **Migration:** all 15 CI repo checks
    passed locally. DOWN (`DROP COLUMN`) was rehearsed in a transaction, restoring the 16 original columns with no
    constraint left. `0b09b09` then went to `main`, and `--dry-run` showed only `20261116000100`. After `db push`:
    0 pending; prod has `duration_ms integer NULL` + `billing_runs_duration_nonneg`; service_role may INSERT,
    authenticated may SELECT, anon nothing. **Engine:** `generate-invoices` **v39 → v40**. The downloaded source
    carries `readPaged`, `resendGate` and `duration_ms`. `package-emails` imports only `dates.ts`, which is
    unchanged, so no other function needed a redeploy. **Apps:** `47996d2` → `main` carries no app code (types
    were in `0b09b09`); Vercel built both successfully. Prod's Resend plan is **Free: 100/day, 3,000/month**, so
    `RESEND_MAX_PER_SECOND` is unset (default 2/s). **Not done:** no live `duration_ms` yet. Coach Kah Hang's
    October was billed on v39 (7 invoices, sealed 2026-11-16). The first v40 run is Little Orcas or Epic Swim
    October. Nightly not dispatched.
107. **Deploy record (2026-11-17): Edge Functions refactor Part A — all 5 functions typed with the generated
    `Database`; no behaviour change.** (`docs/plans/EDGE_FUNCTIONS_REFACTOR_PLAN.md` §3–§4.) Preflight `966f53a` (tooling:
    test.sh list check, bench sees Resend payloads, runtime-identity + G6 cover `supabase/functions`, `config.toml`
    declares `verify_jwt = true` for the two email functions). Part A `ff5c337`…`ff70ac0`: a third generated
    `database.types.ts` in `supabase/functions/_shared/` (G5), every client `<Database>`, G6 20 → 1. **Probe first:**
    public-invoice v3 → v4 from `a9611eb` proved a `../_shared/` import bundles. **Before:** A5 bench IDENTICAL vs
    `47996d2` at 4 sizes (to 181 invoices / 179 emails, Resend payloads included); suite 320/320 ×2; both apps' tests +
    typecheck green; G5 local. **Then** `ff70ac0` → `main` and, from the clean root at that sha, one at a time:
    public-package v3 → v4, public-invoice v4 → v5, credit-note-emails v7 → v8, package-emails v8 → v9,
    **generate-invoices v40 → v41**. After each: version +1, `verify_jwt` as before (false, false, true, true, false),
    and a boot probe that writes and sends nothing — public-* bogus token → `{"error":"not_found"}` 404,
    generate-invoices no auth → 401, the two email functions `POST {}` with the **legacy anon JWT** (the gateway refuses
    the publishable key, #103) → 400 `bad request`. Live reads: a real package (PKG-2026-0001) and invoice
    (INV-2026-0032) → 200. **Not download-provable:** `functions download` returns type-stripped source, identical by
    construction (§7.187); the proof is the per-commit runtime-identity check, the bench and the probes. **Rollback:**
    a worktree at `47996d2` and `supabase functions deploy <fn> --workdir <it> --project-ref cdmjeyauhxcgulhbxmsb`.
    Nightly not dispatched.
108. **Deploy record (2026-11-18): Edge Functions refactor Part B — generate-invoices, package-emails and
    credit-note-emails tiered into dao/ + domain/; no behaviour change.** (`docs/plans/EDGE_FUNCTIONS_REFACTOR_PLAN.md`
    §5.) 19 commits `dbc0997`…`2833602`, each stage gated: census vs the Part A sha (every query chain as a multiset,
    shape counts, `readPaged` text), the tier fence, suite ×2, and — on every engine stage — the bench vs `47996d2` at
    4 sizes (to 181 invoices / 179 emails, Resend payloads included), all IDENTICAL; guard / hard-stop / drawn-set /
    seal mutants proven red. Drivers with functions served from the checkout: money-admin 44/44, unmarked-lessons
    12/12, package-renewal 7/7, referrals 13/13, coach-marking 31/31. CI's repo checks run locally first, all green.
    **Then** `2833602` → `main`, and from the clean root at that sha: credit-note-emails v8 → v9, package-emails v9 →
    v10, **generate-invoices v41 → v42**; `verify_jwt` unchanged (true, true, false); boot probes PASS (400, 400, 401).
    `public-*` not redeployed (their import graph is unchanged since Part A). **Download-proven:** the v42 source
    holds all 8 `dao/` and 12 `domain/` files. **Rollback:** a worktree at `ff70ac0` and `supabase functions deploy
    <fn> --workdir <it> --project-ref cdmjeyauhxcgulhbxmsb`. Nightly not dispatched.

109. **Deploy record (2026-11-18): admin corrects a linked family's details — migration then admin.** CI's repo
    checks run locally first (G5 caught the overrides copies, fixed in `eb3e2f0` before any push); rollback
    rehearsed (DOWN → 0 functions, claims + gender suites green; UP → new file green). `58cd53c` → `main`, then
    `supabase db push` applied `20261118000100`; `migration list --linked` 0 pending; remote grant dump: each of the
    3 functions REVOKEd from PUBLIC, GRANTed to `authenticated` only. **Then** `eb3e2f0` → `main`: Vercel app 126 s,
    admin 273 s; LIVE — `/students` serves "Wrong parent? Unlink from this child"; CI green (`44228555181`). No edge
    function changed (types only). **Rollback:** an admin build without the calls FIRST, then
    `supabase/rollback/20261118000100_admin_edit_family_details_DOWN.sql`. Nightly not dispatched.

110. **Deploy record (2026-11-18): carried-over packages — migration then admin; nightly gate BYPASSED (user).**
    Repo checks run locally first; rollback rehearsed UP → DOWN → UP in one transaction (DOWN md5 = prod's original 10
    bodies). `8a3fa28` → `main`, `supabase db push` applied `20261118000200`; 0 pending; prod md5 = local for all 11
    functions; grant dump: `record_carried_over_package` EXECUTE to `authenticated` only. **Then** `6df68a7` → `main`
    on the user's `/deploy bypass the nightly block` (HANDOVER §9's gate waived for this push only). LIVE —
    `/packages` serves "Existing package (bought before SwimSync)"; CI green (`44258902786`). `--expect` must name a
    page that loads the changed chunk (§7.398). No edge function changed. **Rollback:** an admin build without the
    toggle FIRST, then `supabase/rollback/20261118000200_carried_over_packages_DOWN.sql` (refuses while a carried row
    exists).

111. **Deploy record (2026-11-18): credit-note amount check — migration only.** Prod read first: 0 credit notes, 0 S$0
    invoice items / class rates. Repo checks run locally; rollback rehearsed (DROP CONSTRAINT → the pre-change
    `constraints.test.sql` green; re-ADD → the new one green). `aea616d` → `main`, then `supabase db push` applied
    `20261118000300`; 0 pending; prod `credit_notes_amount_nonnegative` = `CHECK (amount >= 0)`, validated. No
    privilege change (no grant dump). Vercel rebuilt both apps (unchanged code); CI green (`44284869923`).
    **Rollback:** `ALTER TABLE public.credit_notes DROP CONSTRAINT credit_notes_amount_nonnegative;` (no DOWN file —
    one statement, in the migration header).

112. **Deploy record (2026-11-18): `package-emails` names the child — Edge Function, then `main`.**
    `supabase functions deploy package-emails` → v10 → **v11**, `verify_jwt` true; **download-proven** (the v11 source
    holds `students!student_id(full_name)` and `forChildHtml`); boot probe POST `{}` → 400 "bad request". **Then**
    `b475f8d` → `main` (docs + function source; no app code). Vercel app 64 s, admin 251 s; CI green (`44298439607`). **Rollback:** a worktree at
    `aea616d` and `supabase functions deploy package-emails --workdir <it> --project-ref cdmjeyauhxcgulhbxmsb`.

113. **Deploy record (2026-11-18): role delete asks first — `main` only.** `b715ff7` (admin + driver). Admin LIVE —
    `/roles` serves "Delete the role"; CI green (`44301800313`). No backend. **Rollback:** revert `b715ff7`.

114. **Deploy record (2026-11-18): five admin/UI fixes in one push — `main` only, nightly gate SKIPPED on the
    user's word.** `f99052d..ae4ba05` (8 commits, app + admin, no backend; HANDOVER §9 gate waived — no nightly yet
    covered `b715ff7`). Admin 188 s, app 230 s; LIVE — `admin…/invoices` serves "link copied", `swimsync.sg/` serves
    "e.g. Blk 123 Clementi". **Rollback:** revert the range, newest first.

115. **Deploy record (2026-11-18): Calendar columns fill the grid — `main` only, VISUAL-ONLY (D3).** `3aa6c56b`
    (admin + driver; `check-visual-only` VISUAL-ONLY; `verify-admin-calendar` 22/22 on that tree), the 1st unverified
    restyle landing since nightly `44316261362`'s base. Vercel success both apps; bundle NOT grepped (no unique
    string — a flex value). CI `44321611448` green. Same day, no deploy needed: `2c497abb` (CI), `f6c16a33` (test),
    `3662ed92` (engine import paths only, bench IDENTICAL — prod stays **v42** by `/deploy`'s no-behaviour rule).
    **Rollback:** revert `3aa6c56b`.

116. **Deploy record (2026-11-18 late): `public-package` v5 — a brought-in package's page counts from its ORIGINAL
    start.** `5613a402`: `valid_until_preview` and `start_date` anchor on `carried_over_start` (no surface links a
    carried token today). `supabase functions deploy public-package` v4 → v5, `verify_jwt` still false, unknown
    token → 404 `not_found`. Then `main` (docs + source only; no app change, bundle not grepped). CI `44340646411`
    green. **Rollback:** redeploy `public-package` from `5613a402~1`.

117. **Deploy record (2026-11-19): a referred family cannot be brought in; Void referral.** Prod before: 0 pending
    referrals, 0 carried packages. `b053cf5f` → `main` → `supabase db push` (`20261118000400`, 0 pending); prod ACL
    of `void_referral` = postgres + authenticated only (no anon/PUBLIC); prod bodies carry the refusal and the
    `'referral'` audit arm. Then `bb2af88b` (admin) → `main`: LIVE — `/referrals` serves "Reason for voiding this
    referral?". CI `44348346933` green. **HANDOVER §9 nightly gate SKIPPED on the user's word** — no nightly covers
    `3aa6c56`/`bb2af88` yet. **Rollback:** revert `bb2af88b` first (apps), then
    `supabase/rollback/20261118000400_carried_over_referral_block_DOWN.sql` via psql (rehearsed).
118. **Deploy record (2026-11-19): `INVOICE_EMAILS=off` — invoice emails switched off on prod.** No migration.
    `generate-invoices` **v42 → v43**; the downloaded source carries `invoiceEmailsEnabled` and the log line "invoice
    emails OFF". Then `b83aae92` (docs only) → `main`; both Vercel builds green. The user ran
    `supabase secrets set INVOICE_EMAILS=off`. **Verify a secret's VALUE without reading it:** `secrets list` prints
    sha256(value) — `printf off | shasum -a 256` matched (`b4dc66dd…`). Undo: `supabase secrets unset INVOICE_EMAILS`,
    after the runbook's unsent count (PRD §7.7, `INVOICE_RUNBOOK.md`).

119. **Deploy record (2026-12-11): Supabase CLI 2.119.0 → 3.6.0; email functions answer CORS.** No migration (prod 0
    pending, 189 applied). `credit-note-emails` **v10 → v11**, `package-emails` **v12 → v13**, deployed one at a time
    from CLI 3.6.0 (`--yes`); `verify_jwt` still on. Proof, both functions: preflight from admin.swimsync.sg and
    swimsync.sg → 204 + echoed origin; POST without JWT → gateway 401; `{}` with the anon key → 400 carrying
    `Access-Control-Allow-Origin` (§7.408). Then `249f09eb` + `367bd8d4` → `main`. **The admin Vercel build failed once
    on `next/font`** (`Cannot read properties of null (reading '1')` fetching Google Fonts — transient, Vercel-side; the
    same commit built clean locally) → `vercel redeploy` → Ready; app built first time. CI on `367bd8d` green on 3.6.0
    (pgTAP, G5, Deno ×2, roundtrip). Then `61775ce6` (the `/deploy` hook, §7.409) through `/deploy` itself.

120. **Deploy record (2026-12-11): a class can retire once every child has left — migration only.** Through `/deploy`
    (hook mark on `6ec0a629`). Preflight: local == prod md5 for `assert_class_retirable` and the four functions it
    leans on; prod read-only P1–P5 on *Tanglin View Sun 1100am* all empty. `db push --remote --dry-run` listed only
    `20261211000100` → `db push --yes --remote` → `migration list --remote` 0 pending (190 applied). Gate: prod
    `md5(prosrc)` = `515e5bed…` (the tested body), proacl unchanged `{postgres=X/postgres}`. No function deploy (engine
    change is a test only); `6ec0a629` → `main` (docs, tests, migration file; no app code — both Vercel builds
    succeeded, bundle not grepped as nothing served changed). Real proof: the user retired the class from the admin
    panel; prod shows `is_active false`, `deactivated_at` 2026-12-11 23:27 SGT. CI run `48813222083`.

121. **Deploy record (2026-12-11 → 12): the class roster drawer edits — admin app only, three pushes.** No migration,
    no function: every write reuses an RPC/table write already live for the Students page (`close_student_enrolment`,
    `rename_student`, `students.level_id`). `488e111c` (Remove) → `main` after the nightly gate (last nightly green);
    LIVE grep `from this class` on admin.swimsync.sg/classes; CI `48816932460` green. `2b4fbf56` (level picker + "…"
    menu) → `main` **over the §9 nightly gate, by the user's word** (no nightly yet on `488e111`); LIVE grep
    `Remove from this class…`; **CI red** on `check-driver-clock.sh` (§7.411) → `3d03aa4b` (driver comment only) →
    CI `48823385395` green.

122. **Deploy record (2026-12-12): Wave 10's two class-edit guards — two migrations, one at a time, no app/function
    change.** Each: commit → `main` via `/deploy` → `db push --remote --dry-run` (listed only its own file) →
    `db push --yes --remote` → `migration list --remote` 0 pending. `20261212000100` (`f5bf38f7`, `set_class_terms`
    body copied from live, local md5 == prod `b7767f3e…`; prod md5 after = `669388b0…`, matching local); CI
    `48832622713` green. `20261212000200` (`247c8314`, new trigger `trg_class_weekday_locked` + function): remote grant
    dump shows only `REVOKE ALL … FROM PUBLIC`, no anon/authenticated grant — the same shape as `guard_class_price`;
    CI `48835024439` green. Rollbacks: `supabase/rollback/20261212000{1,2}00_*_DOWN.sql`, both rehearsed locally.

123. **Deploy record (2026-12-12): the weekday lock's trigger made `SECURITY DEFINER` — one migration, no app.**
    `20261212000300` (`f8eb472d`, `ALTER FUNCTION guard_class_weekday_locked() SECURITY DEFINER`) → `main` via
    `/deploy` → `--dry-run` listed only it → `db push --yes --remote` → `migration list --remote` 0 pending. Prod md5
    before `c20e226d…` == the rehearsed DOWN's; after `562ced21…` == local UP; `prosecdef` true; ACL `postgres=X`
    only. CI `48946113604` green. Rollback `supabase/rollback/20261212000300_weekday_guard_definer_DOWN.sql`, rehearsed.

124. **Deploy record (2026-12-12): Day field greyed in the admin class form — app-only, nightly gate OVERRIDDEN by
    the user.** `db95cc09` (`9e7f2bd8` app + a BACKLOG commit) → `main`; reads only `lesson_sessions` (live). LIVE:
    `admin.swimsync.sg/classes` serves "this class already has lessons on". CI `48948851739` RED in repo-invariants
    (`check-driver-dates.sh`, the driver's `to_char(…'FMDay')`, §7.411) → `36351f76` (driver only) → CI
    `48949760514` green. No nightly had run over `488e111c`/`2b4fbf56` either: the next one covers all three.

125. **Deploy record (2026-12-12): Wave 11 #13 — the closed-span projection, in the full order: migration → engine →
    app.** (1) `20261212000400` (`052d9efd`, CHECK `student_class_enrolments_inactive_requires_unenrolled_at`): violator
    query 0 right before the push → `--dry-run` listed only it → `db push --yes --remote` → `migration list --remote` 0
    pending; prod `convalidated = true`. No privilege change (a CHECK only), so no grant dump. CI `48954256948` green.
    Rollback `supabase/rollback/20261212000400_*_DOWN.sql`, rehearsed (DOWN → new pgTAP red, others green → UP).
    (2) `generate-invoices` **v44 → v45** from `a018e269` (`domain/tally.ts`, `orderingGuard.ts`); the source
    downloaded from prod contains `studentsEnrolledOn(d, enrolmentSpans)` in both files. Rollback target: v44 =
    the engine as of `052d9efd` (revert `a018e269`, redeploy). CI `48955184525`. (3) `2f880e4c` (`SwimSyncAdmin/lib/classCoverage.ts`)
    → `main` — **before the nightly was read, on the user's `/deploy`**; a logic-only change, so no served string to
    grep. CI `48955883199`. The next nightly covers `488e111c`, `2b4fbf56`, `db95cc09` and `2f880e4c`.

126. **Deploy record (2026-12-13): Wave 11 #14 — the click-then-sleep CI check, driver/CI tooling only.** `4c5edcce`
    → `main` via `/deploy` (no backend, no gate; no app code, so no bundle grep). Vercel app 62 s, admin 206 s; CI
    `49043091786` green with the new step. The nightly gate was already met: scheduled `48961259534` green on
    `47ffb6b` (the dispatched `48956644893` red on `verify-app-auth` was a one-off — same sha, green after). All 20
    touched drivers green on `--only` first.

127. **Deploy record (2026-12-13): Wave 11 #15 — `enable_signup` → `enabled` in `supabase/config.toml`, local config
    only.** `cb9f1a11` → `main`; we never `config push`, so prod auth is untouched. CI `49081562137` green on CLI 3.6.0.
    Evidence (GOTRUE env byte-identical, warnings 2 → 0): `COMMENT_PURGE_PLAN.md` Phase 0.

128. **Deploy record (2026-12-13): comment purge Phases 1–2 — docs, then tooling, no backend.** Three `/deploy` pushes,
    no gate: `aee59ec9` (triage docs) · `d5ff8c05` (search_path pgTAP, billing freeze, hook test) · `24df5a8b`
    (ESLint + `no-comments`, proofs, ratchet). The last changed SwimSyncAdmin's devDependencies and `next.config.ts`
    (`eslint.ignoreDuringBuilds` — without it `next build` fails on the rule): Vercel admin **329 s** (was ~165–206 s),
    app 62 s; CI `49086452291`, `49087470103`, `49089381788` green with every new step run. No served string to grep.
    The Admin lockfile is billing path: it landed before the 2026-12-25 cut-off (S1).

129. **Deploy record (2026-12-13): comment purge Phase 5 — four migrations, one at a time, no app/function.**
    `0f54e549` B1 (8) · `cbd8a4c8` B2–B5 (32) · `608329ca` B6a (45) · `3a22992a` B6b (31): each `db push --dry-run`
    listed only its own file; after each, prod `md5(pg_get_functiondef)` == local and `proacl` unchanged for every
    function (records in `docs/plans/comment-purge-phase5/prod-*.tsv`). Prod 198 migrations, 0 pending. B6 is billing
    path, landed before the 2026-12-25 cut-off; S1 still needs a green scheduled nightly over `3a22992a`. B6b's CI
    `49098811937` first failed at *Start Supabase stack* (registry `Rate exceeded`, port 54322 bind) — re-run of the
    failed job green, no code change.

130. **Deploy record (2026-12-13): reset/invite link lands on the form on a slow device — app-only.** `d653a5b1`, no
    gate. Live bundle verified: `entry-44ea6149….js` holds the module-level `type=recovery` read (§7.417). CI
    `49098130181` green.


131. **Deploy record (2026-12-13): `credit_balance >= 0` CHECK + comment purge Phase 3 D1 test/docs batches.**
    Migration `20261213000500` (`9dc0aab4`): `db push --dry-run` listed only it; prod `parent_tenant_balances` had 0
    rows (none could violate); after, `migration list --remote` 199 / 0 pending and the constraint read back on prod.
    DOWN rehearsed locally (constraint gone → `partial_payment` 16b red → UP re-applied). No app/function change.
    Then tests/docs only, each a fast-forward with no gate: `561dfe4d`, `986f14d6`, `6604a392`, `45b6455c`. CI green:
    `49113247773` (`1a588b72`), `49113914795`, `49114620273`, `49115978830`. Not yet on `main`: `purge/phase3-billing` (`293fcce8`,
    CN002 mapping + engine status types) — N1 `49116825691`, then an engine deploy (§8.187).

132. **Deploy record (2026-12-13): comment purge Phase 3 — non-runtime rows and the dates family.** Tests, CI scripts
    and docs only; each a fast-forward with no gate and no served change: `f3429486` (9 D1 rows; CI `49118629124`
    green), `6c46a7f3` (dates checks + the new `check-sg-tz-assert.sh` step; CI `49120776277`), `48845531` (dates
    docs; CI `49121627388`). Not on `main`, each waiting on its own N1: `purge/phase3-billing` (`293fcce8`, N1
    `49116825691`), `purge/phase3-billing-2` (`3b4ce701`, §7.259 type change, N1 `49120446611`),
    `purge/phase3-runtime` (§7.315), `purge/phase3-bench` (§7.395).
133. **Deploy record (2026-12-13): comment purge Phase 3 — grants/RLS, SECURITY DEFINER/triggers, deploy/CLI.** Tests,
    CI checks, hooks and docs only; each a fast-forward with no gate and no served change: `ba94b3d4` (F03+F04; CI
    `49124158293` green), `0723532d` (F05; CI `49125005937` green), `8f09015b` (F15–F17: shell-traps hook, tooling-traps
    check, watch-deploy refusals; CI `49126600953`), `d451c879` (§7.119 decision; CI `49127039043`). The two later CI
    runs were still running at `/update-docs` — read them first. N1 `49116825691` (`purge/phase3-billing`) GREEN;
    N1 `49120446611` (`purge/phase3-billing-2`) still running.
134. **Deploy record (2026-12-13): `purge/phase3-billing` — engine v46 + the CN002 recovery message.** Rebased onto
    `main` WITHOUT a fresh N1 (user exception: `main`'s 26 commits since the fork were tests/docs/CI only; pgTAP,
    Deno ×2, vitest, jest, typechecks green on the tip; `COMMENT_PURGE_PLAN.md` records it). Order: `functions deploy
    generate-invoices` → v46 (`functions download` holds `EARLY_RETURN_KIND`; behaviour-identical) → gate (0 pending)
    → `0523516a` to `main`. Bundles: app entry and the admin lessons chunk hold "reverse that charge" — the admin
    app-router chunk was found unauthenticated with `curl -H 'RSC: 1' <page url>`, which lists the page's chunks. CI
    `49128531757` green. A watch-deploy `--expect` on a string an earlier commit of the push adds is refused (§7.271).
135. **Deploy record (2026-12-14): comment purge Phase 3 apps — F06 and F07.** Tests, CI checks, a driver fixture fix,
    one type-only app edit (`types(app)`, runtime-identical) and docs; fast-forwards, no gate, no served change:
    `3daeac8f` (F06 batch 1, `verify-active-inactive` 25/25 first; CI `49130176922` green), `70a001c4` (F06 rest; CI
    `49131832572` green), `b474d9a1` (F07; CI `49134697874` green — the first CI run
    of `function_bodies_resolve` and `check-migration-drop-column`). Not on `main`: `purge/phase3-runtime` (§7.315 +
    `5cc92aed` admin typecheck clears Next stubs, §7.11/§7.24) — rebased locally, so its N1 needs the branch
    force-pushed to its own remote first; `purge/phase3-billing-2` N1 `49120446611` GREEN, still unlanded;
    `purge/phase3-bench`.
136. **Deploy record (2026-12-14): the last purge branches, F09, F14 and a watcher fix.** Fast-forwards, no gate.
    Three purge branches landed WITHOUT a fresh N1 by the user's word (HANDOVER §9 item 2): `dee17fb6`
    (`purge/phase3-billing-2`; live admin bundle: new select 1, old 0; CI `49207528560`), `a9c39632` (bench; CI
    `49208575352`), `cadce612` (runtime; CI `49210621592`). Test/docs only, no served change: `95c7f22b` (F09; CI
    `49233685377`), `66f08122` (`watch-deploy.sh` CI grace counts from the CI phase — the old one false-FAILed when the
    admin build took 165 s; proven on its own push, admin 228 s, CI `49235339201` found), `bbd6ed4d` (F14; CI
    `49238403035`). All purge branches are on `main`; the three remote purge branches were deleted.

137. **Deploy record (2026-12-15): `purge/locators` (carrying `purge/billing-fixes`, D11) — engine v47, then apps.**
    0 pending (`migration list --remote`); Deno ×2 378/378. `functions deploy generate-invoices` v46 → **v47**;
    `functions download --use-api --workdir <scratch>` (the scratch dir needs `config.toml`, `templates/`, `.temp/` or it
    refuses): `i.student_name ??` 0 → 1, `cancelledDates` 3 → 6. Apps `1490a256` by fast-forward — repo-invariants first
    refused a stale `driver-routes.tsv` (regenerated); app bundle `gap-2 pb-1 items-start` ×2; CI `49453918030` green.
    `6d6a56d9` (BACKLOG). Second N1 waived by the user. Remote `purge/locators` + `purge/billing-fixes` deleted.
138. **Deploy record (2026-12-16): `purge/phase4-fences` — apps only, comment purge Phase 4 (§8.198).** No migration, no
    function. 24 commits by fast-forward `a31454b9..6f29bb07`; repo-invariants 33/33; `next build` + `expo export` green
    locally. `comments(…)` commits proven by `check-runtime-identical.sh --comments`, so no bundle string to grep — the
    proof is Vercel success on the sha (App 62 s, Admin 227 s). CI `49590404600` green.
139. **Deploy record (2026-12-16): drivers/scripts comment purge + SKILL.md viewport fix — tooling/docs only.** No
    migration, function or app source. Two fast-forwards: `44b43917..ba5ad036` (`19d705ec` rulings + `ba5ad036`
    `comments(drivers-scripts)`), then `e9ab0a97` (run-ui-playwright SKILL.md). Invariants 33/33 before each; Vercel
    success both (no bundle to grep); CI `49596472636`, `49597508392` green.
140. **Deploy record (2026-12-16): atomic invoice write — migration, engine v48, apps; then a CI-only push (§8.200).**
    Rollback rehearsed (DOWN, 36 checks green without it, UP byte-identical). `db push` applied only `20261216000100`; 0
    pending; prod body md5 = local; EXECUTE for `service_role` only. `functions deploy generate-invoices` v47 → **v48**;
    the downloaded bundle calls `create_invoice_with_items`, old separate writes 0 (the download strips types, so a
    byte diff against the repo always differs). Apps `e19c483b..e57b2cb8` by fast-forward (comments + types, no bundle
    string to grep); CI `49698430443` red at "Start Supabase stack" (port 54324 in use), green on re-run. `ac82fc98`
    reserves ports 54320–54329 in `ci.yml` and `ui-drivers.yml`; CI `49700175460` green. The other Edge Functions changed
    in comments only and were NOT deployed. **Undo order: the previous engine first, then the DOWN.**
141. **Deploy record (2026-12-16): failed-write status — engine v49, then apps (§8.201).** No migration; 0 pending;
    `billing_runs.message` confirmed on prod and readable by `authenticated` before the admin read it. Deno ×2 383/383.
    `functions deploy generate-invoices` v48 → **v49**; the download holds `invoice_write_failed`. Apps
    `8b73400c..45524088` by fast-forward; `/invoices` serves "Some invoices could not be saved. Press Generate again."
    (point `--expect` at the route, not `/`). CI `49706352936` green. Undo in either order: an older admin shows the new
    status as raw text, and the new admin still reads every older status. Not exercised: no real save has failed on prod,
    and the message was never clicked through in a browser.
142. **Deploy record (2026-12-16): `purge/phase4-tests` — tests and docs only (§8.201).** `45524088..64f229e3` by
    fast-forward; `comments(…)` commit proven comment-only; pgTAP 2,394; invariants 33/33. Nothing served changed.
143. **Deploy record (2026-12-16): `purge/phase6-skills` — docs, skills and checks only (§8.202).** `8d63b428..a54397a9` by
    fast-forward; no migration, no function. The only file under an app is `Table.test.tsx` (message text). Invariants
    35/35; both Vercel builds succeeded; CI `49731250787` green. Nothing served changed, so no bundle string to grep.
144. **Deploy record (2026-12-16): `tooling/no-comments-lint` — checks, CI and docs only (§8.203).** `67ba7874..cbc78ddd`
    by fast-forward; no migration, no function (`bench.sh` is a local script). Invariants 36/36; both Vercel builds
    succeeded; CI `49736024668` green, the first run with `check-no-comments.sh`. No app file changed.
145. **Deploy record (2026-12-16): Wave 12 — migration, then admin app (§8.205).** `9ef30db6..74e151a2` pushed, then
    `20261216000200` applied: 0 pending, `add_unclaimed_student()` md5 on prod equals local, ACL unchanged. Then
    `74e151a2..d369fe46`. DOWN rehearsed byte-identical. Both Vercel builds succeeded; `/students` serves "set active, in no
    class yet". CI `49763302177` green. Not exercised: no duplicate refused and no child Set active on prod yet.
146. **Deploy record (2026-12-16): engine v50, a no-behaviour cleanup (§8.206).** `generate-invoices` v49 → v50 first, then
    `cda178bd..bf023d10` to `main`. Deno 383×2, both apps' suites, repo-invariants 36/36, CI `49768934286` green. No
    user-visible string to grep, so the proof was `supabase functions download … --use-api` into a scratch folder: all 30 served
    files identical to the commit. Both Vercel builds succeeded; their bundles were not grepped. Other functions not
    redeployed: none calls `fromJson`.
147. **Deploy record (2026-12-16): the six late-answer fixes, both web apps (§8.207).** `394c475f..ddc4a328` (a `--no-ff` merge of
    `fix/stale-async-results`); no migration (0 pending), no function. The nightly gate was waived by the user for this deploy.
    Before: 11 `--only` drivers, both apps' suites and type checks, repo-invariants 36/36. Both Vercel builds succeeded; `/` on
    the app and `/invoices`, `/students` and `/assessment/<id>` on the admin serve strings only this build has. CI
    `49800698541` green. Not exercised on prod: no late or failed answer was provoked there.
148. **Deploy record (2026-12-16): lint rules in three pushes, then the offers fix (§8.208).** `bdb992ff..99ca5305`, `..daff740a`,
    `..cd9432da`: tooling only, nothing served changed. CI was red on the first two (`49815006372`, `49818010591`), at the new
    lint step only, and green on the third (`49822239773`). Then `cd9432da..ef519571`, both web apps; no migration, no
    function. The user waived the nightly gate for it. Before: `verify-package-renewal` 7/7, both suites and type checks,
    repo-invariants 38/38. Both Vercel builds succeeded; `/packages` serves "offers could not be created: ". CI `49825192767`
    green. Not exercised: no offer has failed on prod, and no driver makes one fail.
149. **Deploy record (2026-12-17): Wave 14, driver checks and one admin column (§8.210).** `967abdd4..f9225748` by fast-forward; no
    migration, no function. The only served change is `Table.tsx`'s `wrap` cell. The user waived the nightly gate and asked for a
    full run after the push. Before: every changed driver with `--only`, both apps' suites and type checks, repo-invariants 39/39. Both Vercel
    builds succeeded; the admin stylesheet serves `.min-w-48`, which no earlier build had. CI `49904490412` green. Full sweep
    `49907724493` green on `f9225748`, 77/77 drivers. Not looked at: the Credit Notes page signed in on prod.
150. **Deploy record (2026-12-17): the Add a student hint, with tooling (§8.211).** `94594e30..5719ea7c` by fast-forward; no
    migration, no function. The only served change is the hint text in `AddStudentModal.tsx`. The nightly gate was met
    (`49945864884`, scheduled, green on `f9225748`). Before: the admin suite and type check, the four drivers on the
    `student-identity` fixture, all 50 fixture round trips, repo-invariants 39/39. Both Vercel builds succeeded; `/students`
    serves "The phone is required. The email is optional". CI `49958252761` green.
151. **Deploy record (2026-12-17): five tooling checks (§8.212).** `301fc174..8e8eefa0` by fast-forward; no migration, no function,
    no app file, so nothing served changed. Before: repo-invariants 42/42. CI `49966404677`.
152. **Deploy record (2026-12-17): 17 late-answer fixes in both apps (§8.212).** `baff1ff7..` with `6bc36a18`, by fast-forward; no
    migration, no function. The user waived the nightly gate. Before: both app suites and type checks, repo-invariants 42/42, and by
    hand, without a database reset, nine drivers at their full check count (smoke-app, smoke-admin, parent-pay-claim,
    paynow-fallback, parent-attendance, attendance-guard, assessment, coach-roster, level-skills). It adds no visible text, so
    there is no string to look for in the served bundle.
153. **Deploy record (2026-12-17): four small fixes in both apps, with tooling (§8.213).** `3626a572..3cb7d2b5` by fast-forward; no
    migration, no function. The user waived the nightly gate. Before: both app suites and type checks, `test-watch-deploy.sh`
    20/20, repo-invariants 42/42; no UI driver was run. Both Vercel builds succeeded; the admin's `/coaches` serves "Connection
    lost before the server answered". CI `49985835273` green. Not exercised on prod: no dropped connection, no late claim or price.
154. **Deploy record (2026-12-17): five backlog items in both apps, with tooling (§8.215).** `4864d0a9..b6c19962` by fast-forward; no
    migration, no function (the engine's tests changed, not the engine). **The nightly gate was not met and not raised with the user
    before the push.** Before: both app suites and type checks, repo-invariants 42/42, `verify-smoke-app` 85/85 by hand without a
    database reset. Both Vercel builds succeeded; the app bundle serves "Open in Maps". The admin adds no visible text, so its bundle
    was not checked. CI `50011061546` green. Not exercised on prod: no slow save, no tap on the Maps link. On that day 3 of the 4
    live locations had no address, so no link showed there (Admin → Locations adds one).
155. **Deploy record (2026-12-17): no explanatory subtitles in the admin panel (§8.216).** `2415e123..2efce2f5` by fast-forward; no
    migration, no function, the app unchanged. **The user waived the nightly gate before the push.** Before: admin suite 1696 and type
    check, repo-invariants 42/42, and six drivers `--only`: invoice-overdue 28/28, join-code 9/9, smoke-admin 64/64,
    accounting-packages 6/6, roles 12/12, platform-admin 6/6. Both Vercel builds succeeded; the admin's `/dashboard` serves "The old
    code stops working. Families who already joined stay." CI `50025024883` green. Not checked: no signed-in page was opened on prod.
156. **Prod DATA change (2026-12-17): Little Orcas reset to empty — no code.** Its owner wanted to restart. One guarded `DO` block,
    run BY THE USER in the dashboard SQL Editor (CLI v3 refuses a write from an agent session without `--yes`): dry run first, then for
    real. It refused unless the id, name and join code matched and there were no invoices, credit notes or payouts, and rolled back
    unless every table's row count fell by exactly what it had deleted. Deleted: 20 students, 6 classes, 81 lessons, 257 attendance
    marks, 2 packages (incl. PKG-2026-0002, S$350 / 10 lessons unused), 10 package products, 16 settlements, 10 levels with 42 skills,
    1 location, the September seal, 151 `audit_log` rows and what hangs off them. Kept: the tenant, `SWIM-3JQH`, 2 admin logins, the
    coach, roles, skill grades and the 2 default categories; the one parent login was kept but unlinked. Counters went to 0 and
    `tenants.created_at` to the reset time, because `markable_floor()` and the earlier-month guard read it. Proven on local against
    a copy of the prod rows plus a cloned second tenant (unchanged; guards and two mutations refused). After, by
    `prod-query-ro.sh`: the row counts of all 55 tables equal the backup's minus the deleted rows. #102's and the inactive duplicate's notes are history now.
    The backup was deleted the same evening on the user's word. Not recorded: whether the owner agreed to lose the 10 unused lessons.
157. **Deploy record (2026-12-18): three warnings at the point of action in the admin panel (§8.220).** `ca2eea32..425d36c5` by fast-forward;
    no migration, no function, the app unchanged. **The user skipped the nightly gate before the push.** Before: admin suite 1715 and type
    check, repo-invariants 43/43, and by hand, without a database reset: platform-controls 39/39 and platform-admin 6/6 on the final code;
    class-admin 18/18, coach-roster 30/30 and platform-admin-scope 32/32 on earlier commits of the branch. Both Vercel builds succeeded;
    the admin's `/platform` serves "so it stays there for the family". CI `50097151900` green. Not checked: no signed-in page was opened
    and no child was moved on prod.
158. **Deploy record (2026-12-18): the lesson page's pay line, with workflow Units 2, 3 and 5 (§8.221).** `0bb72499..197b0bc4`, one fast-forward
    push of four commits; no migration, no function, the app unchanged. **The user waived the nightly gate before the push.** Before: admin
    suite 1717 and type check, repo-invariants 45/45, and the seven drivers `drivers-for-change.sh` named, on the pushed tree, each at its floor:
    admin-lesson-detail 28, admin-lesson-nav 23, cancel-lesson 29, enrolment-start 10, front-desk-role 11, generate-invoices 17,
    lesson-detail-guests 29. Both Vercel builds succeeded; the admin's lesson page serves "regular coach is not paid for this lesson", absent from
    that page's chunks before the build (the text alone proves nothing: Substitutes already had it). CI `50113570019` green. Not checked: no
    signed-in page on prod.
159. **Deploy record (2026-12-18): the overnight loop, workflow Unit 4 (§8.222).** `f7903390..b6104e2f`, five fast-forward pushes
    (`afdc2e5f`, `17f3820a`, `27e03466`, `b6104e2f` and this docs commit), tooling and docs only: no migration, no function, no app file, so
    no gate and no bundle check. Before each: repo-invariants green (48/48 at the last). Both Vercel builds succeeded on every push. CI green on
    `afdc2e5f` (`50187867432`), `17f3820a` (`50233049493`), `27e03466` (`50235068788`), `b6104e2f` (`50235672858`), `1cef1edf`
    (`50236813397`) and `07f37150` (`50244685898`): the first night's two items. `3a41e35d` (the loop may change its own new check)
    was still running when this was written.
160. **Deploy record (2026-12-18): the stale move confirm, expand then contract the same evening (§8.226).** `ac3fd103..23717ecd`, four
    fast-forward pushes. `ec6002e1` tooling. `49c49f76` + `20261218000100` (a defaulted third argument, so the live two-argument call kept
    working: its driver passed 39/39 against the new function). `616e7e49` the admin app, confirmed by its new wording in the served
    `/platform` bundle. Then `23717ecd` + `20261218000200`, which refuses a call without it. After each: 0 pending, function md5 on prod
    equals local, ACL `postgres` + `authenticated` only. Both DOWN files rehearsed, body and grants identical. CI green on all four
    (`50290751188`, `50292997827`, `50296634750`, `50297347018`). No engine deploy. No real move was tried on prod.
161. **Deploy record (2026-12-19): the admin title bar, list counts, invoice cards and the to-do dashboard (§8.228).** `3d197d35..776ab600`, one
    fast-forward push of three commits (`b87aeb71`, `bb51b4a8`, `776ab600`); no migration, no function, the app unchanged but for a test.
    Before: admin suite 1749, type check, production build, repo-invariants, and 18 drivers by hand, five of them before the last dashboard
    fixes. 58 drivers apply, over the cap, so the next nightly checks the change. Both Vercel builds succeeded; the admin serves "Lessons
    this week" on `/dashboard`, "Generate a new code" on `/business` and "Claimed, to check" on `/invoices`. CI `50500577573` green. Not
    checked: no signed-in page on prod.
162. **Deploy record (2026-12-20): one row height and one text size in every admin table (§8.229).** `3a5d3137..14ec0a35`, one fast-forward push of
    three commits (`0c9828d4`, `573c4121`, `14ec0a35`); no migration, no function, the app unchanged. Before: admin suite 1802, type check,
    repo-invariants, and 37 drivers by hand **without a database reset**, because another worktree existed; some ran before the review fixes. 52
    drivers apply, over the cap, so the next nightly checks the change. The user chose not to wait for the nightly on #161 first. Both Vercel
    builds succeeded; the admin serves "not shared with siblings" on `/packages` and "WhatsApp chat opened" on `/invoices`. CI `50509019257`
    green. Not checked: no signed-in page on prod.

163. **Student details and international contacts (§8.230, 2026-12-20).** Schema commit `544df8e6` landed first. Rehearsed DOWN and UP against local fixtures, verified function definitions byte-for-byte, then applied only `20261220000100` on production. Zero pending. The grant dump and privilege checks confirmed authenticated access and anonymous refusal for `student_columns` and `student_postcodes`. No Edge Function release. App commit `49f512d9` used the user's one-change driver waiver for unmapped JSON files. Both Vercel builds succeeded. Verified “Visible columns” on `/students` and “Choose country or region” on `/register`. The live picker switched to +60 without signup. Students redirected to login, so signed-in verification used local fixtures. CI `50515883326` and `50516336173` passed. No contact backfill or stricter database trigger shipped.

164. **Contact validation and merge recovery (§8.231, 2026-12-20).** `8f3d9a74` landed first. The rollback restored the original function definitions and grants, and both prior test files passed. The production dry run listed only `20261220000300`. After application, zero migrations were pending. All five function definitions matched local. The grant dump and role probes confirmed authenticated access to `student_merge_contact` and no client access to its private helpers. No Edge Function changed.
    Both release trees passed admin-table-geometry and orphan-report at their existing floors. The web change exceeded the driver cap. The next scheduled nightly covers the rest. Both Vercel builds of `6245ef73` served the expected registration and merge controls. Live registration rejected a Singapore service number before any write. Students redirected to login. Signed-in correction, clearing and retry passed locally. The separately reviewed conversion was verified read-only. Deployment #165 added the general phone triggers. Before rolling back the merge migration, remove contact enforcement with its own DOWN script, then revert and verify the admin build. The DOWN script drops the RPC required by the live merge dialog. CI runs `50566275417` and `50567317319`.

165. **Database contact enforcement (§8.232, 2026-12-20).** The production dry run listed only `20261220000400_contact_enforcement.sql` from `6963afa2`. Applied it and verified zero pending migrations. Both enabled triggers and their function matched local definitions. The schema dump confirmed PUBLIC revocation. Anonymous, authenticated and service roles lack direct execution. The local fixture helper is absent. Read-only comparisons confirmed all existing phone values stayed unchanged.
    Local checks covered stale submissions and refreshed retries, all 33 contact driver checks, 2,483 database tests, and rollback followed by exact reapplication. No web or Edge Function code changed. CI run `50590850919`.

166. **Wave 16 tables and contextual help (§8.233, 2026-12-20).** Verified `f090f67f` as v1.0.0 against both Vercel aliases, 206 migrations and the five active functions. Rehearsed the five rollbacks in reverse order, checked isolation and restored all nine function definitions and grants. Applied `20261220000500` through `20261220000900` before pushing `93741222`. Production has 211 migrations, none pending. All five table RPCs require authenticated access. The 49 hosted TypeScript files matched after transpilation. No function redeployment was needed.
    The 13 selected drivers passed, including 15 orphan-report checks after synchronising the dashboard check with the tenant response. CI exposed an unset tagger identity in the temporary bare repository. `405edd96` fixed that test and passed [CI](https://github.com/kahhangwork/SwimSync/actions/runs/50641590351). Both live domains served that build. Signed-out Chrome loaded each new table RPC in its production bundle and redirected to login. Signed-in behaviour was tested locally. Published v1.1.0 and verified the [version endpoint](https://admin.swimsync.sg/api/version). See [release operations](RELEASES.md).

167. **Wave 16 · v1.2.0 (§8.238, 2026-12-21).** Production had zero students with multiple parent links.
    The local rehearsal matched function definitions across the 21 ordered migrations and their rollbacks.
    All 399 previous-release assertions passed on the rolled-back schema. The remote dry run matched the
    exact set from `20261220001000` through `20261221001700`. After application all 232 migrations were
    present. The remote grant dump and read-only comparisons confirmed 17 function bodies and privileges.
    The new public RPCs require authenticated access. All 49 hosted Edge modules matched after transpilation.
    All five entry points were included. The 53 local checks also covered the test helper and three
    files absent from the hosted sources (`clientBrands.ts`, `database.overrides.ts`, `database.types.ts`).
    The shared type change required no redeploy. Billing stayed at v50.

    Both Vercel domains served `ae549281`. Signed-out Chrome confirmed the build ID, 11 Admin routes
    redirecting to login and all 11 new table RPC names in their served bundles. Signed-in tests ran locally.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50803133643) passed. Both tags resolve
    to that commit and the [version endpoint](https://admin.swimsync.sg/api/version) returned v1.2.0.
    [Manual nightly](https://github.com/kahhangwork/SwimSync/actions/runs/50805639603) failed one guest
    picker order assertion across 79 drivers. Both options appeared, an empty selection was refused and the chosen home class was saved.
    v1.1.0 did not order the embedded enrolments explicitly. v1.2.0 pages them by generated enrolment ID.
    The picker retains that order and shows only class titles. Same-title choices can cause a wrong selection.
    A read-only production count on Dec 21 found zero active students with multiple active enrolments
    in distinct same-category classes sharing a title. See [lesson picker release status](../HANDOVER.md#9-next-steps-pick-with-the-user). Scheduled billing coverage remains a separate check.

168. **Class pickers · v1.2.1 (§8.241, 2026-12-22).** Admin only. No migrations or functions, and all 232 migrations were
    already on production. `ef1697ab` carried the product change with the earlier lesson picker fix. `143858d0` changed one database test.
    Both Vercel builds succeeded. The live Students page carried build `143858d0`, and Students, Make-ups, Attendance, Trials,
    Substitutes and Unassigned each served the new "Some classes look identical" text. Signed-in pages were not opened on production.
    A read-only count found no active production classes that the new rule blocks.
    CI hung twice on `ef1697ab` in `parent_table.test.sql`. With statistics taken while the tables were nearly empty, Postgres
    joined about 1,000 families to each other and ran a row policy on every pair. The same stall was reproduced locally, and
    refreshing the statistics after the bulk insert removed it. The Families page runs the same query. The largest production
    business had 12 families, so it was not at risk. Do not treat a hang there as a CI fault.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50948767086) passed on `143858d0`. Both tags resolve to it and the
    [version endpoint](https://admin.swimsync.sg/api/version) returned v1.2.1.

169. **Faster push CI · no version (§8.242, 2026-12-22).** CI, one database test and documents only. `143858d0..a79875a5` by
    fast-forward from a branch based on `origin/main`, so the Wave 17 commits on local main stayed unpushed. No migrations,
    functions or app code, and the release tool reported no product changes. Both Vercel builds succeeded and both sites answered 200.
    `backend-tests` had replayed the fixtures at nine moments and the Admin suite had run three zones in sequence. They now
    run in parallel, with every check kept. The previous main run took 12m37s. The draft pull request run and
    [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50959080657) each took 6m43s. Runner speed varies.
    `unassigned_table.test.sql` took 106 seconds on one run through the stale statistics of #168. Locally the old test took 22 to 46
    seconds from that state and the new one 0.4 seconds.
    [One run](https://github.com/kahhangwork/SwimSync/actions/runs/50955485101) failed because port 54322 was busy although reserved.
    The holder is unknown. The reservation now runs before any download and the start is retried. The retry is
    proven against a stub only and had not fired on a runner by this release.

170. **Nightly on five runners · no version (§8.242, 2026-12-22).** `a79875a5..a615c0d3` by fast-forward, one CI-only commit.
    No migrations, functions or app code. Both Vercel builds and
    [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50970597819) succeeded. Before the push a full
    [manual nightly](https://github.com/kahhangwork/SwimSync/actions/runs/50961779864) on the branch passed 79 of 79 drivers in 21 minutes, against 76 on
    one runner. The five parts took 17 to 21 minutes each. The rebuilt `ui-driver-run` artifact held the same number of files.
    `report` is red unless every driver is reported exactly once (`scripts/merge-driver-parts.mjs`). Never let a part write
    the rolling issue itself, or a green part closes it. The database start also retries an image download limit now.

171. **Extend fixes · v1.2.2 (§8.244, 2026-12-22).** Admin only. `0f0786f0` was released from its own branch at `5395b0a0` plus `origin/main`,
    so Wave 17 Part B stayed unpushed on local main. The live Packages page served that build and the new "Choose an end date" text.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50971292648) passed.

172. **Packages with no end date, switched off · v1.2.3 (§8.244, 2026-12-22).** The user approved it although `scripts/billing-freeze.txt` existed.
    `20261222000100` was applied and verified before `20261222000200`. Beforehand, both rollbacks run locally gave the 20 replaced function bodies
    exactly as production had them. Afterwards 36 related bodies matched local, and the remote dump showed no PUBLIC or anon execute.
    `public-package` v7 and `package-emails` v14 were deployed next, and their downloaded files matched the candidate. The apps went last at `462a17d8`,
    and both sites served that build. The other three functions had only generated type changes and were not redeployed.
    `credit-note-emails` and `public-invoice` still serve the version with comments, the same code once those are removed.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50976663246) passed.

173. **Old draw and extend locked · v1.2.4 (§8.244, 2026-12-22).** Database only: `20261222000300`, 235 migrations and none pending.
    Production's `draw_package_backlog`, `extend_package` and `extend_package_to` match local, and only `postgres` can execute `extend_package`.
    An admin page opened before v1.2.3 is told to reload when it draws, and gets a plain "permission denied" when it extends.
    The push of `2cb170d9` also carried documents and the redesign mock-up. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/50992419577) passed.
    The [full nightly](https://github.com/kahhangwork/SwimSync/actions/runs/50992468989) the user asked for passed all 80 drivers on that commit in 22 minutes, so it also covers #171 and #172.
174. **Admin redesign, releases 1 and 2 · v1.2.5 (§8.245, 2026-12-22).** Apps only, [PR 31](https://github.com/kahhangwork/SwimSync/pull/31), live at `89442384`. No migration or
    function change. The [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51023951359) passed all 80 drivers on that commit before the push. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51029064286) passed.
    `watch-deploy.sh` reported success in 0 seconds, because the same commit already had a successful Preview build from the pull request. Until that is
    fixed (redesign plan, *Before release 3a*), check that the deployment is named Production and look for words only the new build has.
175. **Admin redesign, releases 3a and 3b · v1.2.6 (§8.246, 2026-12-22).** Migration `20261222000400` first (the `tenant-logos` bucket and four storage
    rules), 236 migrations and none pending. All four rules and the bucket's limits match local by hash. Rollback rehearsed locally. Then the apps, live at `080155e2`.
    The [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51048650055) passed all 80 drivers on that commit before the push. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51052858095) passed.
    `watch-deploy.sh` now waits for the Production deployment. It refuses `--expect` when the last commit adds no user-visible text, so the new wording was checked by hand on five live pages.
176. **Small fixes · v1.2.7 (§8.247, 2026-12-22).** Apps only, live at `a135f246`: the coach app names Settings → Invoices and PayNow, and Coaches shows today's
    rate. Every CI job also got a time limit. Both live bundles carried the new text and the commit. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51096083519) passed.
177. **Admin redesign, release 4 · v1.2.8 (§8.247, 2026-12-23).** Migration `20261222000500` first (payment tags, Overview, two triggers), 237 migrations and
    none pending. Checked on production itself: anon and service_role can call none of the new functions, `student_payment_tags` is read-only with row
    security on, and no child was tagged. Rollback rehearsed locally. Five functions had only generated type changes and were not redeployed.
    Then the apps, live at `cd368bdb`. The [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51100324655) passed all five parts on that commit before the push. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51106226557) passed.
    `--expect` had no phrase that only the last commit adds, so the wording and commit were checked by hand on five live pages.
178. **Same-name children, shadow rates and a database test rule · v1.2.9 (§8.247, 2026-12-23).** Admin only, live at `5ca18377`, with the documents for v1.2.7
    and v1.2.8. No migration, function or billing path. Before the push: 3,468 admin tests, 54 repo checks, `verify-trials` 16 of 16, `verify-makeups`
    15 of 15 and `verify-coach-wages` 10 of 10, all on that commit. After it, the live Trials and Make-ups scripts carried "no birthday" and the site
    served the commit. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51112171894) passed. `--expect` was not used: the last commit adds documents only.
179. **Admin redesign, release 5, and the test audit · v1.2.10 (§8.248, 2026-12-23).** Admin and app, live at `a4e182c5`. No migration and no function. On that code before
    the push: 3,692 admin and 1,039 app tests, both type checks, 54 repo checks and a production build. `verify-coach-roster` (33), `verify-smoke-admin` (82) and
    `verify-admin-table-geometry` (61) passed on release 5 alone, by hand without a database reset, with a few rows of `verify-coach-wages` still in it. No full browser run came first, by the user's decision:
    [run 51202748999](https://github.com/kahhangwork/SwimSync/actions/runs/51202748999) followed and passed all five parts. After the push both sites served the full SHA, and Substitutes, Change history and Credit
    notes carried text they did not carry before. `--expect` was not used: the last commit adds documents only.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51201979625) passed.
180. **Roles keeps its sort, and one link renamed · v1.2.11 (§8.249, 2026-12-23).** Admin only, live at `680ac2b4`, shipped by the test audit session. No migration or
    function. The live pages served "Updating roles" and no longer served "Parent claims". [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51237797702) passed.
181. **Pages outside billing match the mock-up · v1.2.12 (§8.249, 2026-12-23).** Migration `20261223000100` first (`tenants.setup_not_used`), 238 migrations and none pending.
    On production: `guard_tenant_columns` matches local by hash, anon can neither read nor update the column, and all 3 schools start with an empty list. Rollback rehearsed
    locally, and it restored the function production had. Five functions had only generated type changes and were not redeployed. Then the apps, live at `f0f5dcc9`.
    The [first full run](https://github.com/kahhangwork/SwimSync/actions/runs/51244320144) failed `overview`, `packages` and `admin-table-geometry`: two expected the old wording, and one skipped a table that loaded slowly.
    The [second](https://github.com/kahhangwork/SwimSync/actions/runs/51259963949) passed all five parts on the commit that shipped. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51263240561) passed. `--expect` was not used: the last commit changes tests only.
    Ten live pages were opened in Chrome, and Home's amount still to come equalled Total outstanding.
182. **Class prices follow Pricing access · v1.2.13 (§8.252, 2026-12-23).** Shipped by the test audit session, live at `95a94c17`. Migrations `20261223000200` (no class price
    without Pricing access), `20261223000300` (staff can't insert a child directly) and `20261223000400` (logged-in users can't call `class_rate_on`) first, 241 on production
    and none pending. Then the admin panel. No function. Before it: 3,758 pgTAP tests on a private copy, 3,735 admin tests, 54 repo checks and the database types check. The rollback was
    rehearsed and restored every function exactly. On production the changed functions match local by hash, `authenticated` has no INSERT on `students` and no EXECUTE on
    `class_rate_on`, and all 4 admins have Pricing access. Both sites served the full SHA and [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51289580025) passed. The signed-in Classes page was not opened on
    production. No full browser run came first; [the one on v1.2.14](https://github.com/kahhangwork/SwimSync/actions/runs/51293067149) includes this commit and passed.
183. **Billing pages match the mock-up · v1.2.14 (§8.250, 2026-12-23).** Admin only, live at `82584ee7`, on top of the test audit session's v1.2.13 (`95a94c17`). No migration
    (241 on production, none pending) and no function. The user approved the pictures first. The [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51293067149) passed all five parts on the commit that shipped,
    and [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51297560199) passed. The last commit changes tests only, so `--expect` looked for the full commit SHA in the served pages.
    All six live pages were opened in Chrome with no page error, and Total owed on Overview equalled Total outstanding.
184. **Accounting's Invoices bar shows paid and outstanding · v1.2.15 (§8.251, 2026-12-23).** Admin only, live at `8db0d916`. No migration (none pending) and no function.
    The live page served "prior-month debit was added", which only this commit adds. The signed-in page was not opened on production. No full browser run: it is a small screen change.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51306867371) failed one older Accounting test, in one time zone. The fix `8819a324` changes only that test, got no version number,
    and [passed](https://github.com/kahhangwork/SwimSync/actions/runs/51309631836).
185. **Price and coach change separately, and a S$0 class stops billing · v1.2.16 (§8.253, 2026-12-23).** Migrations `20261223000500` and `20261223000600` first: 243 on
    production, none pending. Grants read back from production: signed-in users can call `set_class_price` and `set_class_coach`, `anon` can't, and `coach_rate_on`, both
    `session_pay_amount` and `session_carried_for_coach` are now service_role only. Front desk has Pricing: View in all 3 schools. Rollback rehearsed locally. Then
    `generate-invoices` v51, whose live source matched the commit in all 31 files. The other four functions had only generated type changes, matched the commit and were not redeployed.
    Then the apps, live at `a88edf66`: both sites carry the commit, and Classes and Invoices serve the new wording. The signed-in pages were not opened on production.
    `functions download` returns reformatted code, so compare it by tokens, not by bytes. `--expect` was not used: the last commit adds no new wording.
    Before the push: 3,833 database, 399 billing (twice), 3,881 admin and 1,039 app tests, and 11 local browser checks. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51373553166) passed. No full browser run yet.
186. **Expo 52 to 58 · v1.2.17 (§8.254, 2026-12-24).** App only, live at `dd04fac8`. No migration and no function. Same look. The [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51389256714)
    passed 82 of 82 on that commit. The app needs Node 22.13+, 24.3+ or 26+; both Vercel projects are on 24.x.
187. **The new coach app, and the database half of the app redesign · v1.2.18 (§8.254, 2026-12-24).** Migrations `20261224000100` to `20261224000300` first (246 on production), then `public-invoice` v7 and
    `public-package` v8, then the sites, live at `16eea866`. The other three functions had only type changes and were compared with their hosted code, not redeployed. The
    [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51489374734) passed 83 of 83. First release through a pull request (#36). **Vercel previews are off for branches** from here, in both sites' `vercel.json`:
    a preview used the live database.
188. **The new parent app, and coaches can't remove a child · v1.3.0 (§8.254, 2026-12-24).** Migrations `20261224000400` and `20261224000500` first: 248 on production, none pending, both functions match the tested bodies by
    hash and permissions are unchanged. No function. Then both sites, live at `398f590e`. The [full run](https://github.com/kahhangwork/SwimSync/actions/runs/51512673661) on `04c69ece` passed 83 of 84. The red one, `tenant-suspension`, was the
    test's own wording. It was fixed in the test only and [passed](https://github.com/kahhangwork/SwimSync/actions/runs/51518427764) on the shipped commit; the user approved going live without a second full run.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51519726768) passed. No signed-in page was opened on production. **If the coach app ever goes back before v1.2.18, also run the DOWN file of `20261224000400`**: its Remove button
    needs that permission. Leave `20261224000500` in place, nothing in the old app needs it undone.
189. **Badges after a save, Holidays search, and test tooling · v1.3.1 (§8.255, 2026-12-24).** No migration and no function: 248 on production, none pending. Both sites live at `7fb51e22` through pull request #38, checked by the commit in
    each served bundle. The app's only change is a test setting. The pull request went red twice on one app test's 5-second limit, now 20. [14 chosen browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/51521730434) passed on `be475e62`; no
    full run, the 31 December one covers it. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51528629302) passed. Pages were opened signed out only.
190. **Grade and level history, and two gaps closed · v1.3.2 (§8.256, 2026-12-24).** Migrations `20261224000600`, `000700` and `000800` first, then both sites, live at `057bc994` through pull request #39. 251 on production, none pending. No function.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51546649211) passed.
191. **People with one name told apart, and why a class price is refused · v1.3.3 (§8.256, 2026-12-24).** Admin panel only: no migration, no function. Live at `1d89e9f6` through pull request #40.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51552989960) passed.
192. **The guide website, https://docs.swimsync.sg (§8.256, 2026-12-24).** Landed on `main` at `0bb09d20` through pull request #41; [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51556050514) passed. It is a third Vercel project, `swimsync-docs`, with the
    root folder `SwimSyncDocs`. **Any push to `main` rebuilds it**, and `scripts/watch-deploy.sh` does not watch it. Cloudflare holds a CNAME for `docs`, DNS only. 47 public guides under `/parent/`, `/coach/` and `/admin/`. The apps link to them since v1.4.1 (#194).
193. **Coach updates, the school's check, and one timeline for parents · v1.4.0 (§8.256, 2026-12-24).** Migration `20261224000900` first, then the sites, live at `85e42fcc` through pull request #42. 252 on production, none pending. No function: only generated types changed there.
    Before it: the three functions the migration replaces still matched production, and a [full browser run](https://github.com/kahhangwork/SwimSync/actions/runs/51574175449) passed 88 of 88 on that exact commit. After it: five functions have the same md5 as the tested local ones, the grant dump gives `anon` and `PUBLIC`
    nothing on the 27 functions and 4 tables, and all three sites serve the release. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51578094710) passed. Signed-in pages were not opened. No school has a schedule switched on.
194. **Help opens the guides · v1.4.1 (§8.257, 2026-12-24).** No migration and no function: 252 on production, none pending. All three sites live at `a5df62ab` through pull request #43, each served bundle holding that commit and its guide link.
    [Five chosen browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/51583649205) and [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51586472771) passed. No full run: it touches `SwimSyncApp/features/family`, a billing path, so the 31 December one must cover it.
    Pages were opened signed out only.
195. **Refused saves explained, and a bill follows the class price · v1.4.2 (§8.259, 2026-12-25).** Migration `20261224001000`, then the engine, then the sites, live at `05c56074` (#44): 253 on production.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51695828427) passed.
196. **Coach pay by date, holidays that can be restored, and saves that stop for a newer message · v1.4.3 (§8.259, 2026-12-25).** 19 migrations, `20261225000100` to `20261225001950`: 272 on production. Then
    `generate-invoices` v53, then the sites, live at `b6850cc8` (#45). [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51696496851) passed.
197. **Class prices need Pricing access · v1.4.4 (§8.259, 2026-12-25).** Migration `20261225002000`, applied only once v1.4.3 was served, because the old screens read the price directly. Live at `845cc995` (#46), 273 on
    production. `authenticated` and `anon` can't read `classes.price_per_lesson`; `anon`'s grants are otherwise unchanged. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51697325671) passed.
198. **PayNow QR and birthday picker for phones · v1.4.5 (§8.259, 2026-12-25).** App only, live at `e24a9b1b` (#47). [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51697371577) passed. The [full browser run](https://github.com/kahhangwork/SwimSync/actions/runs/51698438829) on this commit
    passed 85 of 85. All 21 migrations of #195 to #197 were first undone and applied again on a copy. Production's totals were the same before and after.
199. **Missed lesson charges, referral discounts on monthly invoices and the coach question, all switched off · v1.4.6 (§8.259, 2026-12-25).** Eight migrations, `20261226000100` to `20261226000800`: 281 on production, none
    pending. Then `generate-invoices` v54, `credit-note-emails` v12 and `package-emails` v15, then the sites, live at `608ed5e5` (#48). The first version was held: packages with no end date were not switched off.
    One test month billed on the live code and on this one gave the same invoices, credits, coach pay, Accounting and emails. After it, 395 functions matched the tested ones by hash, `anon` got nothing new, and no
    school had a new setting on. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51708490538) passed. `scripts/release.mjs` also names `public-invoice` and `public-package`: they import changed types only, and their built code was identical, so they were not redeployed.
200. **One school's unreadable records no longer stop the others · v1.4.7 (§8.259, 2026-12-25).** No migration. `generate-invoices` v55 and `package-emails` v16, then the sites, live at `4651cc6a` (#49). The new text was found in both
    functions' downloaded source. The same test month gave the same bills. [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51733500724) passed. No full browser run covers v1.4.6 or v1.4.7: both touch billing paths, so the 31 December one must.
    Signed-in pages were not opened on production for #195 to #200.
201. **Headings below the clock on Android · v1.4.8 (§8.260, 2026-12-25).** App only: no migration and no function. Live at `d96c52db` (#50), and both sites serve that commit. [Pull request CI](https://github.com/kahhangwork/SwimSync/actions/runs/51763015799) passed on it, and
    [eight chosen browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/51751395373) passed on `e5d1d052`, before a commit that changes two unit tests only. It touches three files on a billing path, for the space above headings, so the 31 December full run must cover it. The live app was opened signed out only.
202. **Four admin buttons ask first, a settlement covers its own lessons, coach question from 1 January 2027 · v1.4.9 (§8.261, 2026-12-25).** Three migrations, `20261226000850` to `20261226000870`: 284 on production, none pending. No function. Then the sites, live at `417e5474` (#51).
    The three functions and the history policy matched the tested ones by hash, no role can read `private.settlement_lessons`, and marks, invoices, amounts and settlements were the same before and after. [Pull request CI](https://github.com/kahhangwork/SwimSync/actions/runs/51773245159) and
    [seven chosen browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/51772586414) passed on this commit. A run that pretended it was January failed only where it should: pay can't be marked paid while a question is open. Live pages were opened signed out only. It touches billing paths, so the 31 December full run must cover it.
203. **New parents accept the privacy policy, and the phone app's setup · v1.5.0 (§8.262, 2026-12-25).** One migration, `20261226000880`, which only adds: 285 on production, none pending. Then the sites, live at `f3f242dc` (#52). No function:
    only generated types changed, and all 53 files of the five deployed functions matched the release. [Pull request CI](https://github.com/kahhangwork/SwimSync/actions/runs/51791554202) and [seven chosen browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/51791581532)
    passed on that commit, then [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51792837137). On production all 14 parents were marked as already here, only signed-in people can call the two functions, and a test parent accepted, signed up and reached Home. The website's title is still SwimSync.
    No full browser run covers it. A migration is a billing path, so the 31 December one must. Not opened on production: the note on an existing family's Home, and an invite. **To undo:** put the sites back first, then run the DOWN file. It keeps who accepted in a renamed table.
204. **A package pays for lessons in date order, in a school that charges for missed lessons · v1.5.1 (§8.263, 2026-12-26).** One migration, `20261226000900`: 286 on production, none pending. Then the sites, live at `2492a291` (#54). No function changed.
    Every function in `private` and the four replaced public ones matched local by hash and by grant, no role can read the two new tables, and all 348 marks were still there. Production had no package and no school that ever charged. [Pull request CI](https://github.com/kahhangwork/SwimSync/actions/runs/51812982244) passed on that commit.
    Browser tests: [14 of 15](https://github.com/kahhangwork/SwimSync/actions/runs/51808719248) on `a0fb5121`, where `makeups` failed only because it ran at 23:46, then [`makeups` and `coach-question`](https://github.com/kahhangwork/SwimSync/actions/runs/51811810257) on the released commit. Live pages were opened signed out only. The 31 December full run must cover it.
    **To undo:** put the sites back first, then run the DOWN file in one transaction. Rehearsed: marks, charges and package balances stay as they are.
205. **Invoice recovery · v1.5.2 (§8.267, 2026-12-28).** [#57](https://github.com/kahhangwork/SwimSync/pull/57) at `340352f5`.
    Applied 35 migrations through `20261228001800` (321 total, none pending). The 12 protected tables matched on their original columns.
    The grant-only export and effective permissions matched local checks on 82 functions and seven tables. The existing attendance trigger retained its grants.
    Deployed only `generate-invoices` v56. All 52 runtime files across the five functions matched. Then verified the recovery builds on both domains
    (GitHub production deployment IDs Admin `8892612320`, App `8892627027`). [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/52204824246)
    and [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/52206737051) passed after matching the holiday guide to the interim screens.
    **Invoice recovery only.** Keep the expanded schema. Follow the [recovery limits](plans/BILLING_SIMPLIFICATION_PLAN.md#required-release-sequence).
    **Before activation**, pause affected writes, verify the switch is off and obtain explicit revert approval.
    For a v1.5.3 app fault the target is the v1.5.2 app code with engine v56 and all 321 migrations.
    Follow [release recovery](RELEASES.md#recovery-and-history) using a reviewed revert commit and the deploy skill only if every gate passes.
    **No frozen rollback has been demonstrated.** The change back to v1.5.2 touches family billing paths.
    From 1 January `scripts/check-billing-freeze.sh` refuses that push even with approval. The deployment IDs
    identify the builds but do not prove direct restoration is available. Never bypass the freeze.
    If blocked, keep affected writes and billing paused and escalate. Check served builds, invoices and closures before resuming.
    For an engine or schema fault, stop billing and escalate. Neither v55 on the expanded schema
    nor a production schema rollback has been verified. Do not substitute either for app recovery.
206. **Holiday and family apps · v1.5.3 (§8.267, 2026-12-28).** [#58](https://github.com/kahhangwork/SwimSync/pull/58) at `7162819f`.
    No backend change. Verified both commit IDs and new wording in production bundles (Admin `8892738286`, App `8892703309`), the holiday guide
    and version endpoint. Production browser checks were signed out. [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/52205534806),
    [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/52207728826) and the [full run](https://github.com/kahhangwork/SwimSync/actions/runs/52205551608)
    passed on this commit. Both production comparisons found unchanged gross family totals and funding, with no unresolved rows.
    **Reviewed billing remains off.** The comparisons did not verify net invoices under a write pause. No school setting changed.
207. **Admin roster test · v1.5.3 unchanged (§8.268, 2026-12-29).** [#59](https://github.com/kahhangwork/SwimSync/pull/59) at `dd2a32fb`.
    Only the browser driver changed. [All 24 Admin checks](https://github.com/kahhangwork/SwimSync/actions/runs/52427044182),
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/52430571971) and [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/52432535146) passed.
    Both live bundles carried the commit (Admin `8919919337`, App `8919933385`). The version endpoint returned v1.5.3.
    All 321 migrations matched. No backend deploy or new tag.
208. **Billing freeze coverage · v1.5.3 unchanged (§8.269, 2026-12-29).** [#60](https://github.com/kahhangwork/SwimSync/pull/60) at `d763d2c8`.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/52442832194) passed.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/52444446761) also passed on that commit.
    Both production bundles carried the full commit (Admin `8921330201`, App `8921344208`). The version endpoint returned v1.5.3.
    All 321 migrations matched. No backend deploy or product tag. See [freeze checks](TESTING.md#billing-freeze-coverage).
209. **Customer guides and release notes · v1.5.3 unchanged (§8.270, 2026-12-29).** [#61](https://github.com/kahhangwork/SwimSync/pull/61) at `0600bbd7`.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/52477932684) passed before the fast-forward.
    [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/52480535098) passed on the same SHA.
    Both live bundles contained that commit (Admin `8925626425`, App `8925648583`). The version endpoint returned v1.5.3.
    Verified the three public What's new pages, attendance export, extra lesson, shadow coach and holiday instructions.
    All 321 migrations matched. No backend deploy or new product tag.
210. **Release verification · v1.5.3 unchanged (§8.271, 2026-12-29).** [#62](https://github.com/kahhangwork/SwimSync/pull/62) landed at `759c9350`.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/52537952459) and [push CI](https://github.com/kahhangwork/SwimSync/actions/runs/52540743524) passed on that commit.
    The [billing control](https://github.com/kahhangwork/SwimSync/actions/runs/52537920334) matched 771 synthetic records per mode against `7162819f` with identical backend code.
    The [make-ups and trials run](https://github.com/kahhangwork/SwimSync/actions/runs/52488941456) passed 15 and 18 checks on `6c6cfd02`. Those drivers and fixtures were unchanged in the merge.
    Both production bundles contained the full release commit (Admin `8933172414`, App `8933192061`). All 321 migrations matched through `20261228001800`.
    No backend deploy, billing activation or product tag. See #211 for the subsequent documentation build and December checks.
211. **December readiness · v1.5.3 unchanged (§8.274, 2026-12-31).** Both production bundles served
    `4a4bb5f7bceb657373f7d9aa897cdbb74d9afd08` (Admin `8933659647`, App `8933602571`).
    Only documentation changed since #210. The [scheduled sweep](https://github.com/kahhangwork/SwimSync/actions/runs/52870425405) covered that exact build.
    Local `c2d0dd71` matched the live application and tests. Engine v56, reviewed billing off,
    321 migrations through `20261228001800`. The read-only S1 comparison covered 455 shared
    routines, definitions and privileges, tables, columns, policies, triggers, constraints,
    indexes and sequences. Expected environment differences are recorded privately.
    No application or database deployment during this check. Reverify before Generate.
212. **Deploy checks, split command hooks and browser checks · v1.5.3 unchanged (§8.282, 2027-01-01).** [#63](https://github.com/kahhangwork/SwimSync/pull/63) landed at `d79d57b5`.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/53007459822) passed on that commit. The [billing control](https://github.com/kahhangwork/SwimSync/actions/runs/53009948089)
    matched 771 synthetic records per mode. It was required because an earlier comparison sits in this history, not because billing files changed.
    Both bundles served the commit (Admin `8990242793`, App `8990259693`). The hook's production migration check answered in 0.6 seconds.
    The billing freeze marker went with this release. No migration, function or product change.
213. **Staff login recovery · v1.5.4 (§8.282, 2027-01-01).** [#64](https://github.com/kahhangwork/SwimSync/pull/64) landed at `00f3f867`.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/53009960527) passed, the [bill comparison](https://github.com/kahhangwork/SwimSync/actions/runs/53010489678) was identical, and
    the [browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/53009989402) passed: admins 24, coach-disable 13, tenant-suspension 20.
    Both bundles served the commit (Admin `8990443278`, App `8990400318`) and all nine staff access routes refused signed-out calls.
    No migration or function deploy. 321 migrations, 0 pending. The signed-in screen was not opened on production: the owner runs *Check staff logins*.
214. **Eight rare billing cases · v1.5.5 (§8.283, 2027-01-01).** [#65](https://github.com/kahhangwork/SwimSync/pull/65) landed at `7c565bd7`. Migration `20270101000100` went first, then the Admin app.
    Before the push the ten replaced functions on production were byte-identical to local. The rollback was rehearsed: undone, it matched production 10 of 10 and passed `main`'s 5,716 database tests.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/53066005023) passed and the [bill comparison](https://github.com/kahhangwork/SwimSync/actions/runs/53066026768) was identical, 771 records per mode.
    After it, 322 migrations, 0 pending, all 11 functions matched the tested ones, and no app role can run the new one. Both bundles served the commit (Admin `8996971109`, App `8996980920`).
    No function deploy. The signed-in Wages page was not opened on production.
215. **Late lessons, package displays, marked times · v1.5.6 (§8.284, 2027-01-01).** [#66](https://github.com/kahhangwork/SwimSync/pull/66) landed at `6d115c91`. Admin, app and guides only.
    The first [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/53074631781) failed on the table design rule. The [second](https://github.com/kahhangwork/SwimSync/actions/runs/53075292945) passed on the released commit, and the
    [bill comparison](https://github.com/kahhangwork/SwimSync/actions/runs/53075319513) was identical, 771 records per mode. [Browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/53073193825): admin-lesson-detail 32 (again on the released commit), orphan-report 13, package-draw-at-marking 39.
    Both bundles served the commit (Admin `8998026553`, App `8997996972`). No migration or function deploy. 322 migrations, 0 pending. The owner opened Monthly invoices on production and it looked right.
    The lesson page and the parent app were not opened signed in.
216. **PayNow number check and test QR · v1.5.9 (§8.285, 2027-01-01).** [#69](https://github.com/kahhangwork/SwimSync/pull/69) landed at `b2885814`. Migration `20270101000200` went first, then the apps and guides.
    [PR CI](https://github.com/kahhangwork/SwimSync/actions/runs/53117666783) passed, the [bill comparison](https://github.com/kahhangwork/SwimSync/actions/runs/53117704756) was identical (771 records per mode), and the [browser tests](https://github.com/kahhangwork/SwimSync/actions/runs/53117703930) passed: invoice-admin 36, payment-collection 21, paynow-fallback 22.
    Before the push no live number broke the new rule, and undo and redo were rehearsed locally. After it, 323 migrations, 0 pending. The number counts hadn't changed, the changed guard and history policy matched the tested ones, and a grant dump showed no signed-out access.
    Undo keeps one line on purpose: the history policy that limits PayNow confirmations to billing viewers.
    All three sites served the commit. No function deploy: only a types file changed there. The owner scanned a test QR from the local build. The new settings box was not opened signed in on production during the release. The owner opened it later that day, and its test QR worked.
    Just before came the Cloudflare hosting work: v1.5.7 ([#67](https://github.com/kahhangwork/SwimChapter/pull/67), `f0d269c3`) builds the three sites for both hosts, and v1.5.8 ([#68](https://github.com/kahhangwork/SwimChapter/pull/68), `df1b04cf`) names the app to GitHub and Resend, which Cloudflare doesn't do by itself.
217. **No QR picture, private picture store, column dropped · v1.5.11 and v1.5.12 (§8.286, 2027-01-01).** Two releases, apps first: [#71](https://github.com/kahhangwork/SwimSync/pull/71) at `937ee56b`, then
    [#72](https://github.com/kahhangwork/SwimSync/pull/72) at `20359164` with migrations `20270101000400` and `20270102000100`. PR CI passed on both exact commits ([1](https://github.com/kahhangwork/SwimSync/actions/runs/53156500667), [2](https://github.com/kahhangwork/SwimSync/actions/runs/53156561034)).
    Bill comparisons were identical, 771 records per mode ([1](https://github.com/kahhangwork/SwimSync/actions/runs/53156541885), [2](https://github.com/kahhangwork/SwimSync/actions/runs/53159784505)). Four browser tests passed on the Mac with the column gone: paynow-fallback 22, payment-collection 21, tenant-branding 6, app-coach-settings 5.
    After it: 326 migrations, 0 pending, store private, its four access rules gone, and `guard_tenant_columns()` matched the tested one. The three old links opened before and returned 400 straight after, with extra text that skips saved copies. The exact old links still opened 13 hours later: making a store private doesn't clear [saved copies](https://supabase.com/docs/guides/storage/cdn/purge-cdn-cache). The owner deleted the 2 pictures on 2 January 2027, and then all three returned 400.
    No function deploy: only a types file changed there. All three sites served each commit, and no served app or settings script named the column. Pay was not opened signed in on production.
    ⚠ The app's main script returned 500 for about 2½ minutes after the second switch, and at least once after the first ([BACKLOG](../BACKLOG.md#stop-the-app-going-blank-just-after-a-release--s-2027-01-01-v1512-release)).
    Just before came v1.5.10 ([#70](https://github.com/kahhangwork/SwimChapter/pull/70), `d32e66c4`): the 1 January privacy policy with migration `20270101000300`, and releases go to Cloudflare only.
218. **Faster read rules · v1.5.13 (§8.287, 2027-01-02).** [#73](https://github.com/kahhangwork/SwimSync/pull/73) at `1ae28f13` with migration `20270102000200`, database first, then the three sites. PR and `main` CI passed. Bills identical, 771 records
    per mode ([run](https://github.com/kahhangwork/SwimSync/actions/runs/53266999283)). After it: 327 migrations, 0 pending. The live policies and the six new functions matched the tested ones by fingerprint, only signed-in users and the service
    role can call them, and the record totals did not change. The owner saw the same children as coach, admin and parent. No function deploy.
219. **The folders take their SwimChapter names · v1.5.14 (§8.287, 2027-01-02).** [#74](https://github.com/kahhangwork/SwimSync/pull/74) at `a702c490`, sites only. PR and `main` CI passed and bills were identical ([run](https://github.com/kahhangwork/SwimSync/actions/runs/53276390167)).
    The owner changed Root directory on the three Cloudflare Workers just before the push, and on the frozen Vercel projects afterwards: until then Vercel missed its off switch and reported failed builds.
    The app's main script loaded every time after both releases. Its first download took 0.8 seconds on v1.5.13 and 11.5 seconds on v1.5.14.
220. **Visitors switch only after the new app's files are ready · v1.5.15 (§8.287, 2027-01-02).** [#75](https://github.com/kahhangwork/SwimChapter/pull/75) at `74e9cdff`, sites only. PR and `main` CI passed. No billing path changed. The owner changed the app Worker's deploy
    command just before the push ([why](../features/deploy.md#the-two-web-hosts)). The build took a minute longer, and the app's main script loaded 477 times out of 477. Its first download took 0.96 seconds.
    **The GitHub project was then renamed from `SwimSync` to `SwimChapter`.** Old links and the old Git address redirect, so never create a new project called `SwimSync`. The version label reads the project by its
    permanent ID and kept working. To undo, rename it back.
221. **SwimSync became SwimChapter · v1.5.16 (§8.288, 2027-01-02).** [#76](https://github.com/kahhangwork/SwimChapter/pull/76) at `0b32410a`. Migration `20270102000300` (privacy policy date) went first, then `public-invoice` v9, `public-package` v10,
    `generate-invoices` v58, `package-emails` v18 and `credit-note-emails` v14, then the sites. [PR CI](https://github.com/kahhangwork/SwimChapter/actions/runs/53300393938) and [`main` CI](https://github.com/kahhangwork/SwimChapter/actions/runs/53302734065) passed. Bills identical, 771 records
    per mode ([run](https://github.com/kahhangwork/SwimChapter/actions/runs/53300428779)). Browser tests: [14 of 15](https://github.com/kahhangwork/SwimChapter/actions/runs/53299409489). `referrals` still expected the old link address and [passed once corrected](https://github.com/kahhangwork/SwimChapter/actions/runs/53300736121).
    After it: 328 migrations, 0 pending, every downloaded function file identical to the release, and 21 browser visits on the real sites passed, old addresses included. The owner signed in on a phone and as admin, and checked a payment link's address.
    The owner changed the Supabase site address, redirect links, email sender and two templates, and the Resend keys, before the push. A real password email arrived from the new sender.
    **The payment links were not replaced**, by the owner's choice ([BACKLOG](../BACKLOG.md#replace-the-payment-links-left-over-from-swimsync--s-2027-01-02-swimchapter-launch)). A few admin page files were missing for under two minutes after the switch, then loaded every time.
    Not tried on production: invitation, bill and package emails from the new sender.
222. **Two-step sign-in for admins · v1.5.17 (§8.289, 2027-01-03).** [#77](https://github.com/kahhangwork/SwimChapter/pull/77) at `28b64a11`. Migration `20270102000400` went first, then the three sites. [PR CI](https://github.com/kahhangwork/SwimChapter/actions/runs/53319587159) passed.
    Bills identical, 771 records per mode ([run](https://github.com/kahhangwork/SwimChapter/actions/runs/53319583362)). Fifteen browser tests passed on the Mac, five of them on a second try after fixes to the test tools, and `two-step` also pinned to 1 October 2026.
    Before it, live had no authenticators and its functions matched the ones the undo restores. After it: 329 migrations, 0 pending. The eight functions and two policies matched the tested ones by fingerprint, and signed-out visitors can call none of them.
    All three sites served the commit, and five server routes refused a signed-out call. No function deploy: only a types file changed there. Undo: put the previous admin site back first, because the new one asks the new database function.
    Not tried on production: setting up an authenticator, and the emails Supabase can send when one is added or removed. The owner turns those emails on in the Supabase dashboard.
