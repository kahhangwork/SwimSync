# Handoff — deploy hook checks

**Branch:** `fix/deploy-hook-checks` · **Base:** main @ `7ef5f199` · **Closed:** 2026-12-31
**Commits:** `5b1eeef8`, `9037ddd9`, then this file. Local only. Not pushed.
**Shared resources:** no migration, no database rows, no ports, no dev servers.

## What changed

- The deploy hook reads remote main and the live tag again before every production command. It refuses if either moved, if the
  remote cannot be read, or if the marked billing comparison expired or was replaced.
- Plain output redirection such as `2>&1` is accepted. Chained commands and pipes are refused.
- A push to main split over lines, placed on a heredoc's opening line, sent as `HEAD` from main or captured in `$(…)` is now
  recognised, so it needs a mark like any other push to main. Chained or captured pushes are always refused.
- `mark --billing` requires a comparison for a release classed as billing by hand.

Evidence on `9037ddd9`: `test-require-deploy-skill.sh` 235 of 235, `scripts/billing` 18 of 18, all 56 repo-invariants steps, and a
read-only recheck against the real remote. Codex reviewed each round. Its last three findings are accepted limits.

## To graduate, from the root checkout on main

1. `BACKLOG.md`: delete "Recheck the remote release during the deploy window" and "Distinguish shell redirection from a second
   deployment command" once this branch lands.
2. `BACKLOG.md`, web hosting item: add "update the deploy hook". It knows a push to main is the app deploy. It will not recognise a new
   host's deploy command and gives no warning. The SwimChapter rename needs the same step if the `swimsync-live` tag, `main` or
   `supabase/` is renamed.
3. `BACKLOG.md`, S: confirm that `.codex/hooks.json` really fires the deploy hook in a Codex session. It is configured and untested.
4. `BACKLOG.md`, S, low priority: `block-unattended.sh` and `block-shell-traps.sh` miss a command split by a backslash line break or on a
   heredoc's opening line. Confirmed with a split `supabase db reset`, which would wipe the shared local test data. Production is safe
   overnight, because `scripts/overnight.sh` blanks every credential and proves each one refused. Fix it when either hook is next edited.
5. `BACKLOG.md`, *Deliberately not doing*:
   - A Git pre-push check. The user questioned the need on 2026-12-31. `/deploy` types its commands plainly, so the current hook
     covers normal deploys.
   - More text rules for odd shell spellings in the deploy hook. The limits are in `features/deploy.md`.
6. `docs/TESTING.md`: the line calling `test-require-deploy-skill.sh` "34 cases, not in CI" is wrong. It has 235 and CI runs it.

Accepted limits: the mark and the comparison receipt are plain local files, so hand-editing both defeats the hook. A log path that is a
symlink into `supabase/` is not resolved.
