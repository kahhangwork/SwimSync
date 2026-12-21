# SwimSync constraints

Use CLAUDE.md, HANDOVER §9, applicable Gotchas and the
[Waves plan](../../../docs/plans/ADMIN_WAVES_16_19_PLAN.md) when relevant.
Only the coordinator manages Git, integration, shared helpers, contracts, generated files,
fixtures, drivers, hooks, workflow files and releases. No worker writes HANDOVER.md, BACKLOG.md or PRD.md.
Only the root coordinator writes living docs. Independent verification never replaces
outside review. Require the opposite CLI before accepting any slice, including singletons.
Check worktrees, briefs and actual session ownership before dispatch and shared operations.
Follow docs/WORKTREES.md. One exclusive owner for DB operations, resets, fixtures,
Mailpit, edge runtime, servers and browser runs. No resets beside siblings. No edits
to served files during checks. Overnight worktree blocks DB, servers and drivers until
morning cleanup. Never initiate overnight automation or a full sweep here.

Strict singletons include billing, payments, auth, permissions, RLS, data integrity,
migrations, shared UI or contracts and changes to verification infrastructure. Keep
all applicable grants, rollback, type, security, freeze and December checks. Root alone
authors one migration at a time on db/… and lands it before dependent work.

1. Start a clean local branch from an identified integration base with prior work accounted
   for. Per slice prove meaningful failure without the fix and green with it. Run focused
   suites and all mandatory per-change checks. Run shared full suites once at integration
   where no earlier gate requires them. Keep consecutive Deno twice where applicable.
   Follow [candidate transfer](candidates.md) for isolated work. Use /commit-review through
   local commit for each slice. Review from the pinned implementation base only when all preceding
   changes have their own reviews. Preserve the full outgoing review otherwise. Record
   each actual app selector result on its clean commit with the parent SHA. Keep nightly
   reds. For eligible groups create a private directory once with `PICKS=$(mktemp -d)`
   and checkpoint its absolute path. Restore PICKS from that path in each new shell. On each new clean app commit run from repo root

   ```bash
   batch_changes=$(git status --porcelain --untracked-files=all) && test -z "$batch_changes" &&
     sha=$(git rev-parse HEAD) && test -d "${PICKS:?}" && test ! -e "$PICKS/$sha" &&
     scripts/drivers-for-change.sh "$sha^" > "$PICKS/$sha.part" &&
     test -s "$PICKS/$sha.part" && test "$(git rev-parse HEAD)" = "$sha" &&
     batch_changes=$(git status --porcelain --untracked-files=all) && test -z "$batch_changes" &&
     mv "$PICKS/$sha.part" "$PICKS/$sha"
   ```

   On any failure stop consolidation. Preserve existing selections. Use ordinary
   verification for an empty selection. Never reconstruct historical reds from today's run.
2. Freeze a clean integrated tip. Run full applicable suites and use the
   [UI procedure](../run-ui-playwright/SKILL.md#integrated-local-checks) for app work.
   Use a fresh verifier for every batch, delegated singleton and strict change. This is
   acceptance against requirements, interactions and evidence, separate from individual
   outside reviews. No repeated identical review on unchanged inputs. Strict corrections
   repeat full tests, outside review and fresh verification.
3. Only after acceptance may an authorised local fast-forward preserve the exact tree.
   Verify destination ownership, clean state, ancestry and resulting tree. No landing
   partial batches. Rebase or conflict invalidates integration evidence. Repeat suites,
   drivers and fresh verification and review changed patches or assumptions again.
4. Local commits and checks never mean live. Shipping stays per change unless the user
   explicitly authorised a grouped release. If separate releases are required, use
   singletons for those landings. Recheck the complete outgoing range from fetched
   origin/main, including all earlier commits, docs and release gates. Require online
   exact-tree driver evidence for that base and apply the UI coverage comparison to
   grouped UI work. Follow /deploy in full only with authority. Never bypass hooks,
   release preview, backend-first sequence, production verification or CI.
