# Shell and source-scanning tooling

## What it is

The repo's checks are bash scripts and Postgres/grep scans run by CI's `repo-invariants` job and locally before every
push. They run on two shells: macOS bash 3.2 (and zsh for the session's own commands) and CI's bash 5.

## How to reach it

- `scripts/check-*.sh`, `.claude/skills/run-ui-playwright/drivers/check-*.sh`, `scripts/lib/`.
- All of them at once: `scripts/check-repo-invariants.sh`. Run it before landing on local `main` too: a hand-picked list missed one check and put a red `main` in front of other sessions (2026-12-25).

## How to drive it

- Each check carries a canary that must fire on every run; a missed canary exits 2.
- The session's own commands: `.claude/hooks/block-shell-traps.sh` (zsh word-splitting, `grep -c` chains, `for path`).

## Gotchas

1. **Postgres takes a regex's greediness from its FIRST quantifier (§7.92).** A `.*?` after a greedy `\s*` is greedy
   and eats the rest of a function body. Prefer an exact `replace()` or a removal anchored on a marker.
2. **Bash arithmetic on a zero-padded month is octal (§7.306).** `$((09 - 1))` errors in August and September. Write
   `$((10#$m))`, and self-test month arithmetic in any date guard.
3. **macOS bash 3.2: `"${A[@]}"` on an empty array is `unbound variable` under `set -u` (§7.359).** CI's bash 5 accepts
   it. Expand as `${A[@]+"${A[@]}"}`; there is no `mapfile` and no `declare -A`.
4. **Tooling keyed by path misreads a moved file (§7.394).** Before moving a file, grep `scripts/` and the tests for
   its old path; for G6, remove the cast rather than moving it.
5. **A grep narrower than the call form misses the call sites that matter (§7.142).** `supabase.rpc(` missed six
   calls, including `close_student_enrolment()`. Grep for the method (`\.rpc(`), never the receiver, and check a
   "complete" result against one call site you already know.
6. **`block-git-stash.sh` sees only a real invocation.** It strips quoted strings and heredoc bodies first, so a
   commit message or grep that mentions the stash command never blocks. The accepted gap: a stash inside a quoted
   string run by `bash -c "…"` is not caught. Use a WIP commit; the stash stack is shared by every worktree.
7. **"Exit code 0" is the last command's, not the test's.** A command that ends in `echo` or `tail` reports 0 after a red
   run. Before acting on a GitHub run, read `gh run view <id> --json headSha,conclusion`, in a separate call from the action:
   local `main` was once moved on a red run because both were in one command (2026-12-24).
