# Handoff: names, shadow rates and the bulk test check (worktree closed 2026-12-23)

For the next `/update-docs`, which places these and then deletes this file.

**Shipped:** v1.2.9, `5ca18377`, on 2026-12-23. Admin only: no migration, no function, no billing path.

| Commit | What |
|---|---|
| `22ffb2e6` | Trials and Make-ups show a birthday beside a name two children share |
| `205b9440` | The class drawer reads every shadow rate. Coaches never says "Not on payroll" when rates reload after Wages access ends |
| `9ee9f33f` | `check-pgtap-traps.sh` refuses a bulk database test that queries before it analyses (`bulk-analyze`) |

The notes in the worktree's own list were already placed in `5ca18377`. Only the items below remain.

## docs/DEPLOYMENT.md: add record 178
- **Same-name children, shadow rates and a database test rule · v1.2.9.** Admin only, live at `5ca18377`, pushed after v1.2.8. The push also carried
  the documents for v1.2.7 and v1.2.8. No migration: 237 on both sides, none pending.
- Before the push, on that commit: 3,468 admin tests, the type check, 54 repo checks, and three browser tests run locally: `verify-trials`
  16 of 16, `verify-makeups` 15 of 15, `verify-coach-wages` 10 of 10.
- After it, the live Trials and Make-ups scripts carried "no birthday", which they did not before, and the site served the full commit SHA.
- [Push CI](https://github.com/kahhangwork/SwimSync/actions/runs/51112171894): read the result from the run.
- `--expect` was not used, because the last commit adds documents only.

## HANDOVER.md
- Top line: remove "Three small fixes are merged on this Mac, not live; another session is shipping them". v1.2.9 is live.
- §8.247: "merged and not live at the time of writing" is now live as v1.2.9.
- §9: delete *Three fixes being shipped by another session*. The `pickers-checks` worktree is retired.
- §9, nightly: no extra run was asked for. The next scheduled run is the first full one on `5ca18377`.

## Local database
- The three browser tests left their own writes in it. If you need a clean one, check `git worktree list` and running sessions first (`docs/WORKTREES.md`), then reset.
