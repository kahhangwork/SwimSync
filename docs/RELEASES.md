# SwimSync product releases

Only use publication inside the shared deploy workflow on an authorised production release. A release identifies one verified production commit across both apps and the backend. Package versions, native store versions and Supabase function counters stay independent. Run commands at the repository root.

## One-time activation

Completed on 2026-12-20 with v1.0.0 at `f090f67f`. For subsequent releases use [Each deploy](#each-deploy). The procedure below records the initial setup.

1. Configure `SWIMSYNC_RELEASE_TOKEN` on the Admin server in production only. Use a fine-grained GitHub credential limited to this repository with read-only Contents permission. Never use a public environment variable for it. On Cloudflare each build takes its commit from git, because a build started in the dashboard reports the branch name. On Vercel it comes from `VERCEL_GIT_COMMIT_SHA`. Keep tag pushes for `v*` and `swimsync-live` restricted to release operators and allow atomic updates of the live pointer. Do not enable production deploys on tag events.
2. Before the first new release, obtain explicit approval to label the current verified production state. Use a clean checkout whose HEAD equals remote main with full history. If the CLI has not landed yet, run it by absolute path from the implementation checkout while keeping the working directory at that clean tip. Never label local work that is ahead. Run `node scripts/release.mjs baseline` to preview v1.0.0. Verify both existing web bundles, remote migrations and all deployed functions against this source. Account for documentation-only commits by checking identical product content. If parity cannot be established, stop and reconcile.
3. Use the evidence procedure below. Publish the baseline only once. Check the endpoint after the release that installs it. A missing token or tag leaves the display unavailable without blocking normal app use.

## Deferring activation for an urgent fix

Only before the first baseline, confirm that `node scripts/release.mjs history` succeeds with an empty array, remote fetch and push destinations match, and there is no previous activation or pending publication. Stop on errors, uncertainty or inconsistent tags. Obtain explicit approval for this specific unversioned fix. Follow all ordinary deploy gates, record the verified production SHA and pending baseline in the handover and leave tags untouched. Recheck production parity before any later baseline.

## Each deploy

Use the deploy skill. Keep the JSON preview in a private temporary file outside the checkout, e.g. `proof=$(mktemp)` followed by `node scripts/release.mjs > "$proof" && printf '%s\n' "$proof"`. Retain the printed path across shells. Default patch covers fixes and small adjustments. The user can select `minor` for an added capability or `major` for incompatibility. Show the recommendation before shipping. No separate version commit is needed.

A skip means no version step. For a release, retain the preview fields unchanged. Add the following fields to the JSON using actual evidence. Replace placeholders and include one entry for every preview surface.

```json
{
  "summary": "Admins can export all filtered credit notes.",
  "guides": "Admin > Billing > Credit notes — update the export instructions.",
  "verified": {
    "admin": {
      "sha": "<full preview SHA>",
      "result": "live",
      "evidence": "<exact production deployment and observed bundle or behaviour check>"
    }
  }
}
```

The deploying agent writes these fields. Draft the customer-facing summary from the verified behaviour, excluding implementation details. Record which role, task and instructions changed, or write “No guide change” with a reason. Do not include secrets or customer data. The CLI validates attestations. It cannot independently observe production.

- For `app` and `admin`, confirm the exact deployed commit and served bundle on each live domain. Never accept a superseded build, HTTP status alone or a watcher exit alone.
- For `database`, record the last verified migration and zero pending. For each `function:<name>`, record the deployed version and behaviour or bundle check. Changes under `_shared` conservatively require checking every function. For generated type-only changes, verify unchanged deployed runtime content against the candidate and record the evidence without redeployment. Review relative imports and the affected `[functions.*]` settings in `supabase/config.toml`. Verify each changed JWT setting on the deployed function. The scanner follows relative TypeScript imports. Check any aliases or dynamic imports separately. Test-only and comment-only changes need no release when Step 1 confirms no product behaviour or shipped artifact changed.
- For backend-only work, sync the verified source to main through the normal deploy gates before tagging. If the remote tip differs, leave publication pending. Never push unrelated local work to satisfy this check.

After verification, run `node scripts/release.mjs publish "<retained absolute proof path>"`. The CLI prepares private notes and requests a single atomic remote transaction for the immutable annotated version and leased live tag. Both tag names refer to the same annotated tag object. The annotation contains only the version. After at least 30 seconds, confirm `https://admin.swimchapter.com/api/version` reports the expected version. Check the expanded Admin sidebar, coach Settings and parent Profile. Live identifies the product. Build identifies the loaded commit and can legitimately differ after backend-only releases. The client refreshes on focus. Local builds without a build ID are labelled local.

## Recovery and history

Run `node scripts/release.mjs history` for verified remote releases and available private records. The ignored Git common directory under `swimsync-releases/` holds commit subjects, customer drafts, guide impact and evidence. Records survive worktree closure but disappear with the clone. Back them up privately before retiring a clone. Remote tags retain the version, timestamp and commit. Where private records exist, the CLI checks the preceding tag identity. A fresh clone cannot detect every deleted intermediate patch when a subsequent release resets the patch number. Never publish these records as customer documentation.

If publication fails, check remote tags and main first. A prepared record without a matching remote release is pending. Retry the same proof on the same verified tip if unchanged. A completed transaction skips on retry. Reconcile changed tips, conflicting notes or unexpected tags manually. Never force a version tag, fall back to separate pushes, or redeploy just to fix metadata. A rollback is a new verified revert commit and a new release. If the live label is unavailable, check the server credential, tag and cache before changing release history.

Local checks use `node --test scripts/release.test.mjs` and the ReleaseVersion tests in each app plus Admin's version route tests. They require no production credentials.
