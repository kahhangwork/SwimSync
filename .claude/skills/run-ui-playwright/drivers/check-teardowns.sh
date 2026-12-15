#!/usr/bin/env bash

set -euo pipefail
cd "$(dirname "$0")"

missing=()
for f in fixtures-*.sql; do
  case "$f" in *-teardown.sql) continue ;; esac
  [[ -f "${f%.sql}-teardown.sql" ]] || missing+=("$f")
done

if ((${#missing[@]})); then
  echo "✗ ${#missing[@]} fixture(s) have no teardown script:"
  printf '    %s  →  needs %s\n' "${missing[@]/%.sql/.sql}" >/dev/null 2>&1 || true
  for f in "${missing[@]}"; do
    echo "    $f  →  create ${f%.sql}-teardown.sql"
  done
  cat <<'EOF'

A fixture seeds the SHARED local database. Without a teardown, the only way to
clean up is `supabase db reset`, which rebuilds that database from whichever
branch is running and takes a sibling worktree's state with it.

Write the teardown next to the fixture. Copy the shape from
fixtures-attendance-guard-teardown.sql:
  • delete by EXACT id or a UUID prefix the fixture owns — never a name pattern
    (`LIKE '%Guard%'` works today and takes a real child called Guardiola later)
  • reverse any UPDATE the fixture made, not just its INSERTs
  • delete audit_log rows authored by the fixture BEFORE the profile
    (actor_id is NOT NULL / NO ACTION — docs/GOTCHAS.md §7.50)
  • clean up what the DRIVER wrote too, not only the fixture
  • end with a SELECT that prints 0 for each thing removed, and 1 for each seed
    identity that must have survived

Then prove it round-trips: snapshot table counts, apply the fixture, apply the
teardown, and assert the counts are identical. See docs/WORKTREES.md Phase 4.
EOF
  exit 1
fi

lone=()
for t in fixtures-*-teardown.sql; do
  [[ -f "$t" ]] || continue
  [[ -f "${t%-teardown.sql}.sql" ]] || lone+=("$t")
done
if ((${#lone[@]})); then
  for t in "${lone[@]}"; do
    echo "✗ $t has no fixture: nothing loads it and the round trip never runs it — add ${t%-teardown.sql}.sql, or undo through the UI (§7.102)"
  done
  exit 1
fi

echo "✓ all $(ls fixtures-*.sql | grep -vc -- '-teardown.sql') fixtures have a teardown, and every teardown its fixture"
