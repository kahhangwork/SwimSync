# Rename SwimSync to SwimChapter

Decisions of 29–31 December 2026. Planning only. The [execution checklist](../../HANDOVER.md#pending-execution) puts the rename after the infrastructure checks. December billing and the freeze removal were completed on 1 January 2027. Obtain separate authority for implementation, deployment, production changes, spending and sending messages. No general announcement, new marketing site, store submission or paid subscription.

Keep existing payment links working until launch. Replace the public links for all previously linked invoices and packages at launch. Preserve accounts, records, payment history and school identities. Sign-in again is acceptable.

**Before publishing this plan**, the root owner must align [HANDOVER §9](../../HANDOVER.md#9-next-steps-pick-with-the-user) and the build order, store prerequisites and rename entry in [BACKLOG.md](../../BACKLOG.md) on local `main` after integration. Link here, keep infrastructure checks before the rename and preserve the launch rule above. Verify all three documents agree before any push to `main`.

## Launched, 2 January 2027

Live as v1.5.16 ([deployment 221](../DEPLOYMENT.md)). These lines replace any older wording below.
- **The payment links were not replaced.** Families had just been sent their bills again, so the owner kept every link. §5 waits in the [backlog](../../BACKLOG.md#replace-the-payment-links-left-over-from-swimsync--s-2027-01-02-swimchapter-launch).
- **No record for the bare domain or `www`**, by the owner's choice. A landing page may go there.
- **Still on the old name:** [Workers, the live tag, the release token and the local test database](../../BACKLOG.md#finish-the-swimchapter-rename-behind-the-scenes--s-2027-01-02-swimchapter-launch).

## Update, 1 January 2027

These lines replace older wording below where they differ.

**Changed since the plan was written**
- The three sites run on Cloudflare. Going back after a release means the previous Cloudflare version. The Vercel copy has the old name and its certificates start ending on 12 February 2027, so it is not a way back.
- Done on 2 January 2027: `swimchapter.com` is on Cloudflare. `app.`, `admin.` and `docs.swimchapter.com` open the three live Workers, which still show the old name. Resend's sender records and DMARC are in place. The bare domain and `www` have no record yet: send them to the app on launch day.
- A renamed Worker starts with no routes and no secrets. Add both, then switch. Keep the old Worker for a day.
- A moved folder needs its Cloudflare build folder changed in the same sitting. Pass: each live site shows text that only the new build has.

**Owner's decisions, 1 January 2027**
- Rename everything before launch, internal names included. Launch as soon as it is ready. Replace old payment links on launch day.
- Never launch between pressing Generate and sending the last bill. If both are close, launch first, so the bills carry the new links.
- Each school's admin sends the new links to its own families. The owner tells the other schools the day before.
- Privacy policy: change the name, remove the sentence about the future rename and date it launch day. Every family sees the Home note once. The text, `PRIVACY_VERSION` and the database date change together in a launch-day commit.
- Keep the current contact address for launch. A support mailbox can come later. App emails come from `noreply@swimchapter.com`.

**Settings to change on launch day, outside the code**
- Cloudflare build setting `NEXT_PUBLIC_APP_URL` for the admin. The code's default is used only when it is missing.
- Supabase function secrets `APP_URL` and the sender address, if set. Supabase sign-in: site address, password link list, email sender and the two email templates.
- Resend: `swimchapter.com` verified before any email uses it.

**Checks before launch**
- Release this only after the new domain, its three sites and the verified email sender work. From that release, every link and email uses the new addresses, whatever the old setting says.
- No built site or function holds `swimsync.sg` as a link it sends. Both read their address setting, and ignore an old or empty one.
- Count package offers still waiting for payment. Packages has no way to send a pending offer's link again, so replacing those tokens needs an answer first.
- Pause “I have paid” on both public pages before replacing the link tokens, and let requests in progress finish (section 5). As a second safeguard, a press that reads the old link just before the swap and saves just after is refused. A press saved before the swap stays recorded.
- Settled on 2 January 2027: a replaced link says it no longer works, to ask the school for a new one, and not to pay again. Pressing “I've paid” on a page that was already open says the same. The words are in `SwimChapterApp/lib/paymentLinkText.ts`. A page opened before that release keeps the old message, to press again, until it is reloaded. Nothing is recorded from it. Include one in the rehearsal, and release the new words before replacing any link.
- Invite an admin, a coach and a parent once the sender address is verified. Package emails report success even when Resend refuses them.
- Settled on 2 January 2027: the sites forward from the old addresses themselves, so going back to an earlier version also undoes it. Ordinary pages open the new sign-in page with “We've moved to SwimChapter. Please update your bookmark.” Registration, welcome, privacy, forgotten password and guides keep their page. Payment, invitation and password links stay on the old address. Leaving a payment page moves the person too. Someone using an old invitation or password link finishes there and is moved on their next visit. No query or sign-in token is passed on.
- Ask each admin to save any half-finished settings first. Unsaved edits stay behind on the old address.

**What happens to each name**

| Name | What we do |
|---|---|
| "SwimSync" on screens, in emails, guides, page titles and browser test text | Change to SwimChapter |
| `swimsync.sg`, `admin.`, `docs.` in links we create | Change to `app.`, `admin.` and `docs.swimchapter.com` |
| The same addresses in the lists of sites allowed to call our services, and in the password link list | Keep the old ones beside the new until the old sites stop, then remove them |
| The logo, icons and browser tab pictures | Replace with B2 |
| Folders `SwimSyncApp`, `SwimSyncAdmin`, `SwimSyncDocs`, package names and Worker names | Change before launch, in one step of their own |
| GitHub project, tag `swimsync-live`, `SWIMSYNC_RELEASE_TOKEN` | Change before launch, after the release tools accept both names |
| Local database name `supabase_db_SwimSync` (`project_id`) | Change with the folders. The local test database is rebuilt |
| `swimsync.now`, the test clock setting | Keep. It is inside applied database changes |
| `swimsync-settings:` and `swimsync:settings-saved` in the browser | Keep. Nobody sees them, and changing them would drop unsaved drafts |
| `@swimsync.test` test logins | Keep. They are test data |
| Applied database changes, old plans, session notes, release records | Keep as history |
| "Outside SwimSync" on payments already recorded | Keep. New ones say "Outside SwimChapter" |
| Guide pictures | Take again on the renamed build, before launch |

## 1. Establish when work can begin

December invoices were generated and delivered on 1 January 2027. Do not hold later invoice messages for the rename. After launch, send replacements only under the eligibility and approval rules in §5. If nobody still needs to pay, send nothing.

- **⚠ RISK 2 MITIGATION** Keep billing code and schema aligned with production. Check the exact live build including documentation pushes, applied database objects and billing mode before starting.
- **⚠ RISK 2 MITIGATION** Begin rename development only after the [infrastructure checks](../../BACKLOG.md#build-order) are complete and the owner authorises implementation. Outstanding balances do not delay development. Continue checking the bank as payments arrive. Never enable email, retry old months or backfill delivery stamps for the rename. Keep reviewed billing, missed lesson charges and cron off.
- **⚠ RISK 3 MITIGATION** Confirm DNS control, registrar and recovery contacts. Keep domain decisions, dates, responsible owner, risks and the launch checklist in the private operations record. Record the live revision and provider settings without secret values.

## 2. Confirm hosting, mail and design

Before development, record the eligible hosting route and fallback, privacy gaps and recovery
readiness in the private review. Identify any unresolved launch blockers. If the current host
qualifies, the staff-access fix can wait. Before relying on a new host, resolve interrupted
staff updates and verify each login. The release checks below and §5 still apply.

- **⚠ RISK 6 MITIGATION** Confirm an eligible host and fallback before release. Use the [hosting review](README.md#parallel-planning-results). Require a matched hosted comparison and a successful rollback rehearsal before migrating. Keep the move separate from the rename. No purchase or provider move without approval.
- **⚠ RISK 6 MITIGATION** Confirm available Resend sender domains, quotas and a tested transition sequence. If both domains cannot coexist, rehearse a bounded mail pause, verification, recovery and queue reconciliation before proceeding. Verify `noreply@swimchapter.com` for Auth SMTP, Admin API and Edge API sends. Check SPF, DKIM, DMARC, return path and MX against the chosen support mailbox and transactional sender. Verify receipt at the support mailbox and the intended reply identity before enabling replies. Use approved test recipients only.
- **⚠ RISK 7 MITIGATION** Inventory case variants in content, filenames, identifiers, settings, install metadata, accessibility, privacy contacts, PDFs, exports, invites, referrals, WhatsApp, errors, email, guides and release notes. Classify active names, dated compatibility aliases and immutable history. Keep applied migrations, historical evidence, issued references and customer data intact. Record exceptions with owners. Update tests and drivers deliberately outside bulk substitutions.

- **⚠ RISK 7 MITIGATION** Update `.claude/hooks/require-deploy-skill.sh` with any new host’s deploy command, and with any rename of `main`, the `swimsync-live` tag or `supabase/`. It gives no warning about a deploy command it doesn’t know. Prove the new command is refused without a mark.
- **⚠ RISK 7 MITIGATION** Before implementation, obtain the owner’s decision on the short privacy policy wording, contact, version and any required notice. Remove the future-tense rename sentence at launch. Keep the existing privacy contact unless separately approved. If the version changes, update `PRIVACY_VERSION` and `private.privacy_version()` together via the app and a new migration. Verify the Home notice returns and sign-up records the version shown. If retaining the version, verify existing acceptances remain valid. Finalise the full policy against the completed account deletion feature and publish it with that feature.

### Logo direction — B2 “Current”

On 30 December 2026 the owner approved the [B2 “Current” artwork, icons, favicon and brand guidelines](assets/swimchapter-b2/README.md) at `a67525c8`. Use those SVGs for the rename. The original Turning Page concept below is for comparison only. Implementation and deployment still require separate approval.

![B2 Current. A blue wave folds into an open book beside the SwimChapter name. Below are three app icon sizes and the white mark on Lane Blue.](assets/swimchapter-b2-current.png)

- **⚠ RISK 7 MITIGATION** The review covered the open page gap at 16, 24, 32 and 48 px, blue on white, white on blue and white on dark. The phone home screen and app and Admin headers were simulated. Verify the integrated screens and device masks during the rename. Preserve the existing layout and each school’s own logo.
- **Apply during the authorised rename.** Update `DESIGN.md`, `brand/README.md`, `brand/mark.svg` and its variants. Adapt `brand/render.mjs` because its small-size adjustment changes the old mark’s stroke width. Regenerate icons, favicons, splash and adaptive assets. Verify the inline Admin logo, app, guides and install previews all match the approved SVG.

## 3. Prepare internal and release changes

- **⚠ RISK 5 MITIGATION** Teach consumers both layouts first. Cover CI, hooks, skills, drivers, repository checks, watcher, `scripts/lib/billing-paths.txt`, `scripts/billing/gate.py`, `snapshot.sh`, `compare-billing.yml` and `scripts/release.mjs`. Prove old and new billing paths both trigger checks. Resolve exact Docker names from each tested revision’s `project_id`. Compare the old live release against the renamed candidate in both billing modes.
- **⚠ RISK 5 MITIGATION** Coordinate GitHub and local `SwimChapter`, `SwimChapterApp`, `SwimChapterAdmin`, `SwimChapterDocs`, package names, locks, stack, environment variables, external labels, project roots and build contexts. Rehearse a clean build and rollback before moving roots. Drain sibling sessions and overnight work. Preserve local configuration, data and release records privately. Reopen the renamed checkout, verify remote URLs and confirm trusted active hooks.
- **⚠ RISK 5 MITIGATION** Transition `swimsync-live`, protected tags, release records, billing evidence, server-only `SWIMSYNC_RELEASE_TOKEN` and `/api/version` coherently. The version reader rejects redirects. Verify direct repository URLs, matching annotated tag targets, prior release reconstruction and the displayed version after cache expiry. Retire aliases only after rehearsal and successful transition.
- **⚠ RISK 7 MITIGATION** Change Expo `web.name` and `storeIdentity.drift.test.ts` together. Preserve `com.swimchapter.app`, scheme and slug `swimchapter`, owner `swimchapter-app`, hosted database, identities and storage. Use compatible new migrations for mutable database names or embedded copy only when necessary.

## 4. Prove the new addresses

- **⚠ RISK 3 MITIGATION** Use `app.swimchapter.com` for parents, coaches and payments, `admin.swimchapter.com` for Admin and `docs.swimchapter.com` for guides. Temporarily redirect the new apex and `www` to the app. Verify HTTPS, nested-route refresh, guide paths and role landing screens. Keep legacy hosts controlled.
- **⚠ RISK 3 MITIGATION** Map the old app’s `/register`, `/welcome`, `/privacy` and `/forgot-password` to the same paths on `app.swimchapter.com`. Map published guide paths to their counterparts on `docs.swimchapter.com` using the guide inventory. Use fixed destinations without incoming parameters. Replay the old links and check signed-out registration, signed-in routing, referral code entry from a shared message, public privacy access, reset requests and a guide for each audience. Update the link in `referralShare.ts` and check new shares directly open the new welcome page.
- **⚠ RISK 3 MITIGATION** Redirect ordinary visits to the old app and Admin sign-in addresses to their respective new sign-in screens. Show “We’ve moved to SwimChapter. Please update your bookmark.” on arrival using a fixed, non-sensitive marker. Clear the marker so the saved bookmark points to the clean address. Test direct visits and repeat visits through the saved bookmark show no reminder. Exclude recovery, invitation, payment and callback routes. Discard incoming queries and fragments. Use an explicit safe fragment on redirects to prevent [fragment inheritance](https://www.rfc-editor.org/rfc/rfc9110.html#section-10.2.2), then clear it on arrival. Test every redirect hop in a browser with synthetic query and fragment markers, including the Auth fallback to the root URL. Neither marker may reach the destination or start a session. No broadcast.
- **⚠ RISK 3 MITIGATION** Configure explicit origins in both public handlers, shared CORS, Admin version API and local and hosted Auth. Update site URL, welcome, invite and resend routes, recovery templates and callbacks. Replace request-derived production invite origins. Check local legacy `swimsync://` entries against the existing Expo scheme. Preserve local ports 8081 and 3000, signup confirmation off and the shared link lifetime. Test each role, fallback invite links and older unexpired mail. Let old links expire or obtain permission to reissue. Never forward auth parameters. Native reset verification stays with store preparation.
- **⚠ RISK 1 MITIGATION** Use one validated app origin for `APP_URL`, `NEXT_PUBLIC_APP_URL`, defaults, invoice Copy link, WhatsApp, package offers and resends. Remove host inference from `useGenerateOffers`. Reject missing or legacy production configuration after cutover. Test compiled bundles, stale tabs and queued messages. Check invoice email’s app link separately from public payment URLs. Preserve school sender names.

## 5. Replace public payment links once

**Required before rotation (31 December).** Confirm a current restorable copy. Rehearse recovery with fictional records and prove retired invoice and package links stay invalid while current links still work. Defer rotation if proof is incomplete. No live export or restore is authorised here.

- **⚠ RISK 2 MITIGATION** Before implementation inspect installed functions, triggers, constraints and grants. Obtain private aggregate counts by school, status and token presence. Rehearse on isolated synthetic data covering multiple schools, nonempty and empty package sets, claimed, settled, void, superseded, disputed, discounted and suspended cases. Respect invoice non-null constraints and preserve null package tokens. Prove client token writes remain forbidden.
- **⚠ RISK 1 MITIGATION** Verify both public payment pages and their underlying services reject retired links, including requests in progress during launch. Require zero changes from rejected claims. Preserve eligibility and idempotency for current links. Include suspended schools in the rehearsal. Their existing invoices remain accessible through current links while their packages remain blocked.
- **⚠ RISK 4 MITIGATION** At launch, update PRD §4.4, `SuspendModal.tsx`, `SuspendModal.test.tsx` and `verify-tenant-suspension.mjs` together. Explain that suspension preserves current invoice links. Test a current link before and after suspension and confirm a link replaced at launch stays invalid in both cases.
- **⚠ RISK 2 MITIGATION** Prepare a privileged single-use operation separate from routine deployment. Lock both tables against concurrent issuance and changes, recheck approved totals and rotate every non-null token in one transaction using independent 16-byte random values encoded as 32 lowercase hex characters. Require complete turnover, no reuse across either old set, unique replacements and unchanged non-token fields, ledgers, claims, reminders, delivery stamps and entitlements. Abort on any discrepancy. Commit a durable completion marker atomically. A repeated run changes zero rows. Rehearse interruption, concurrent writes and recovery. Never persist a token mapping or expose credentials or family data in evidence.
- **⚠ RISK 1 MITIGATION** Only after approval and new-host verification, pause issuance, sends, public claims and stale Admin access at the server. Drain requests and old queues. Invalidate old sessions and wait for outstanding access to expire before reopening token reads. Prove an old tab cannot fetch fresh credentials. Switch every producer, retire legacy payment pages to generic help without forwarding paths, queries or fragments, then rotate once. Require obsolete credentials to fail and fresh ones to retain expected access. Use controlled fixtures for writes. Resume only after reconciliation.
- **⚠ RISK 4 MITIGATION** Before rotation, identify outstanding invoices at suspended schools. Their staff and families cannot retrieve those invoices through the school’s normal screens. Require a verified replacement route through an authorised operator for every eligible family or pause rotation. Rehearse delivery using synthetic records without restoring staff access. Keep suspended schools’ packages excluded.
- **⚠ RISK 4 MITIGATION** Obtain separate approval of recipients, channel, operator and delivery window before retiring links. Compare that window with actual due dates and rehearse a bill due tomorrow. If approval is missing or a family could miss its deadline, postpone rotation. Agree how to handle failed deliveries with each school before launch. Escalate any missed delivery window immediately. Only an authorised admin may extend a due date through the existing process and tell the family separately.
- **⚠ RISK 4 MITIGATION** Give authorised admins fresh links for previously linked records within their existing permissions. Prepare individual replacements solely for unclaimed, still-payable outstanding invoices and pending packages with positive amounts. Recheck school, family, entitlement, status, recipient and amount before sending. Hold inactive or uncertain cases for private resolution. Exclude settled and superseded records. Never regenerate offers or invoices. Offer creation invokes email automatically. Preserve manual WhatsApp Send and distinguish opening a chat from delivery. Require separate approval of recipients and channel. Reconcile skips and retries privately.
- **⚠ RISK 4 MITIGATION** Keep unresolved claims out of reminders. If an admin later marks a pre-launch claim **Not received** and payment is due again, prompt that admin to share the current link under the same eligibility and approval rules. Rehearse this for both invoices and packages. Verify the current link shows the notice and accepts a new claim, the retired link stays invalid, and settlement or a new claim before sending cancels the reminder. Never send automatically.
- **⚠ RISK 1 MITIGATION** Before rotation restore verified compatible settings and code if necessary. After rotation keep sharing paused on failure and recover on the new domain with fresh tokens intact. A backup restore must never reactivate retired credentials.

## 6. Release and follow-up

- **⚠ RISK 5 MITIGATION** Apply [verification and local UAT](../../01_SESSION_WORKFLOW.md#verification) per change. Prove focused failures then passes. Use root `db/…` branches, one compatible migration at a time, rollback rehearsal, pgTAP, grants, generated types and consecutive Deno runs. Verify the frozen candidate with applicable suites, builds, guides, invariants and fresh independent verification. Require the authorised published billing comparison on the exact candidate, main and verified live revision within 24 hours of deployment checks. No full nightly without explicit authority.
- **⚠ RISK 5 MITIGATION** Use `$deploy` per authorised release with trusted hooks. Apply compatible migrations, then engine and named functions individually, then sites. Verify function versions and changed behaviour, all three served builds, Singapore server region, auth and delivery separately from CI. Keep a tested recovery target for each release.
- **⚠ RISK 3 MITIGATION** Redirect only safe legacy paths to fixed destinations. Remove old Auth, CORS, API, email and provider trust after the transition. Retire recovery addresses, sessions, storage, shortcuts, caches, outstanding links and mailbox dependencies. Verify legacy credentials cannot work. Check for dangling DNS and hosting bindings. Review aggregate visits without collecting URLs or identifiers. Record remaining reliance on old addresses and the limits of the bookmark reminder privately with the owner before changing domain arrangements. People who never revisit sign-in may miss the move.
- **⚠ RISK 7 MITIGATION** Check for active old branding outside recorded exceptions. Align backlog, handover, PRD, store plan, deployment notes, guides and operations at their documentation checkpoints.

## Pre-commit gate

Block any change with an unchecked applicable item. Keep launch evidence separate from rehearsal.

- [ ] **Critical** December delivery, billing checklist, owner freeze removal, infrastructure checks and implementation authority confirmed before development. December and the freeze removal were confirmed on 1 January 2027. The infrastructure checks and authority are still needed.
- [ ] **Critical** Rotation rehearsal proves zero old-token access, stale claims, fresh links to legacy hosts or financial changes.
- [ ] **Critical** Recovery preserves link revocations. Role access, hosting eligibility and mail transition proven. Replacement preparation sends nothing.
- [x] The owner approved the final B2 artwork and the size and contrast previews in §2 on 30 December 2026.
- [ ] Verify the integrated icons, headers and device masks against the approved artwork during the rename.
- [ ] Applicable stage tests, independent verification, `$commit-review`, documentation and release controls complete.
- [ ] **Before publication on main** the root owner has checked the actual text of HANDOVER §9 and BACKLOG against this plan, including priority and replacement of existing links at launch.
