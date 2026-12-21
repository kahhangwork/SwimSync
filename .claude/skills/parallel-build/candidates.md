# Independent app candidates

Use only within an explicitly requested parallel-build. The coordinator owns every
Git operation. Keep the normal procedure for solo, strict, shared, dependent or
non-source work. These tools support ordinary nested JS/TS admin pages and mobile screens or features and their tests.
Freeze reads the existing billing and protected-path rules via check-unattended-scope.sh --paths.
This neither starts nor changes overnight automation. The path filter is only a backstop. Check semantic risk and strict exclusions first.

## Dispatch from a clean integration branch

1. Record the real repository, worktrees, overnight state and resource owners. Pin
   a clean reviewed full HEAD as BASE. Map each ready ID to exact disjoint paths,
   inputs (including transitive dependencies), tests and owner. Check new files for
   naming collisions. Confirm no shared change or upstream dependency between IDs.
2. Per candidate run `node scripts/wave.mjs open "$BASE"` in the coordinator root.
   Record the returned private dir and base. This creates a detached shallow checkout
   with no remote, shared index or registered sibling. It copies tracked files only.
   It is **not a sandbox**. Check project trust and permissions. Never copy env files
   or credentials. No services, database, browser, deployments, real data or remote
   operations there. Never infer stack ownership from its worktree list.
   The marker blocks the reset and driver wrappers only. Direct Supabase, Docker,
   database and driver commands still reach shared resources and are forbidden.
3. Give each engineer its absolute candidate root and the standard brief. Require
   confirmed working directory and HEAD before edits. Use isolated offline dependencies
   from verified lockfiles where available. Never share writable caches or link another
   checkout's dependencies. Use serial execution if access, required hooks, privacy,
   dependencies or meaningful red/green proof cannot be provided. Continue other IDs.

## Review independently as ready

Join that candidate's writers. Run focused checks, prove red and green, inspect the
whole diff, filenames and untracked contents and apply /commit-review including traps
and documentation decisions. Keep coordinator-owned living docs in the integration
checkout under the existing same-push rule with their own reviewed commit when needed.
Stop on any unrelated edit. Stage explicit files for inspection in the candidate only.

Run `node scripts/wave.mjs freeze "$BASE" path1 path2` with every changed path as a
separate quoted argument. Save the JSON privately. It includes a patch path, base,
staged tree and digest. Screen before invoking the existing outside script with BASE
**from this candidate**. No delegation by the reviewer. Repeat freeze after review.
Require identical base, names, tree and digest. For a correction preserve both snapshots,
compare their patches, follow /commit-review closure and freeze the accepted version.
A snapshot alone proves no review. Never commit inside a candidate.

## Integrate one at a time

- Record the clean destination branch and full HEAD as PARENT. Require
  `git merge-base --is-ancestor "$BASE" "$PARENT"`. Inspect every intervening commit,
  including changes later reverted. Stop on foreign edits or changed ownership.
  If inputs, assumptions, rules, tests or interactions changed or are uncertain,
  rebuild from the new parent and repeat proof and outside review. Only known disjoint
  earlier accepted slices may move the parent without invalidating review.
- Confirm no served files are in use. Verify the saved patch digest with
  `shasum -a 256 "$PATCH"`, inspect it and run `git apply --check --index "$PATCH"`
  then `git apply --index "$PATCH"`. No forced or three-way application. Run
  `node scripts/wave.mjs freeze "$PARENT" path1 path2` with the identical file list.
  Require matching digest and names. Record the new tree separately. Review full
  staged contents and traps again. Do not repeat an identical outside review.
- Rerun focused checks on the combined checkout. Reconfirm branch, parent, frozen
  state and ownership. Commit through /commit-review Step 5 locally with hooks.
  Verify the parent and tree of the commit match PARENT and the new frozen tree.
  Save online picks immediately. Continue the [integration gates](project.md).
  On any discrepancy stop affected work and preserve evidence. Never reset to recover.
- Keep private paths in the checkpoint. After interruption match every pending candidate
  to its pinned revision, patch and live owners. Recreate lost inputs and redo invalid
  proof. Retire temporary copies only after verified transfer, no pending writers or
  unique work and permission for cleanup. Never remove the real checkout.

## Measure the wave

Create a private directory with `mktemp -d`. Record its path as METRICS outside Git.
From the integration root run `node scripts/wave.mjs event "$METRICS" start` once.
Log one event per occurrence using the same command with engineer (new), reuse,
slice (accepted), review, recheck, suite, verifier, driver (one execution), retry,
regression, pause, resume or finish. Include failed attempts. Append an optional
integer token count only for known non-overlapping usage. Never record prompt text.

`node scripts/wave.mjs summary "$METRICS"` reports event counts, elapsed wall time
between first and last events including pauses and the sum and count of token samples.
Missing usage is unknown. Report partial samples as partial. Compare equal-scope
waves by accepted slices per hour, tokens per slice when complete, retries and
regressions. These local observations grant no acceptance or release authority.
