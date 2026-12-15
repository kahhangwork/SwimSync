#!/usr/bin/env bash

set -euo pipefail
usage() {
  cat <<'USAGE'
Loads every UI fixture, unloads it, and fails if either half does not work.

WHY THIS EXISTS. No fixture was applied by CI until this script, so a fixture
could rot for a week and nothing said so. Two classes of breakage shipped that
way, and BOTH were found by accident:

  §7.62  a migration moved the schema out from under two fixtures
         (20260719000600 made students.tenant_id NOT NULL; two fixtures insert
         students without it). Unloadable for a week.
  §7.63  a fixture wrote rows it does not own — an unscoped CROSS JOIN in
         fixtures-unmarked-lessons.sql enrolled and marked present EVERY
         student in the database, 6 children instead of 2.

What made both silent is psql's default: it aborts the ONE failing statement,
prints into a wall of output, and carries on with the rest of the file. The
fixture half-loads, the driver then scores low, and the low score reads as a
PRODUCT regression — §7.62 is exactly why verify-attendance-window.mjs's 0/4
sent someone hunting a bug in the attendance window that did not exist.
So: ON_ERROR_STOP=1. A half-load is a failure here, loudly, on the day it lands.

THE TWO PASSES, AND WHY THE SECOND ONE IS NOT OPTIONAL

  Pass 1 — isolated.  For each fixture: snapshot every table's row count,
           apply, apply the teardown, assert the counts came back identical.
           This is the round-trip harness from docs/WORKTREES.md Phase 4; run
           by hand once, it caught two teardown defects that looked correct by
           reading (a stray parent_tenants row; a teardown that could not reach
           a session its fixture deliberately leaves unmarked).

  Pass 2 — stacked.  Apply all fixtures in sequence WITHOUT tearing down
           between them, then tear down in reverse. §7.63 only appears with a
           sibling's rows already present — testing each fixture on a clean
           database is what missed it on the first manual pass.

           The detector is the comparison between the passes. A fixture that
           touches only its OWN rows produces the same per-table delta whether
           it runs alone or on top of thirteen siblings. §7.63's signature is
           precisely that the deltas DIVERGE: +2 enrolments isolated, +6
           stacked. Any divergence fails the build and names the table.

Run locally (the Supabase stack must be up):
  .claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh
  .claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh --only unmarked-lessons
  .claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh --isolated-only
  .claude/skills/run-ui-playwright/drivers/check-fixture-roundtrip.sh --now '2026-10-01 07:59+08'

--now '<past ts WITH an offset>' loads AND tears down every fixture at that
moment (docs/plans/PIN_DRIVER_CLOCK_PLAN.md, CI guard 3): app_now()/app_today()
in the fixtures read the pin. The pin rides on PGOPTIONS — on THIS script's
own psql sessions only — so nothing database-level is written and the script
stays sibling-safe. ⛔ Never a database-level pin here: only run-all-drivers.sh --now
and scripts/clock-unpin.sh write a database-level swimsync.now. Apply and
teardown share the pin, so a teardown finds the rows its fixture derived.
Both modes refuse a stack that already carries a stale pin (scripts/clock-unpin.sh).

It leaves the database exactly as it found it, so it is safe to run against the
shared local Postgres while a sibling worktree is working (docs/GOTCHAS.md
§7.55) — that is the property pass 1 asserts, not merely assumes.
USAGE
}
cd "$(dirname "$0")"

ONLY=""
ISOLATED_ONLY=0
NOW_IN=""
while (($#)); do
  case "$1" in
    --only) ONLY="${2:-}"; shift 2 ;;
    --isolated-only) ISOLATED_ONLY=1; shift ;;
    --now) NOW_IN="${2:-}"; [[ -n "$NOW_IN" ]] || { echo "--now needs a timestamp with an offset" >&2; exit 2; }; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -m1 '^supabase_db_' || true)"
if [[ -z "$DB_CONTAINER" ]]; then
  echo "✗ no running supabase_db_* container — start the stack with \`supabase start\`" >&2
  exit 1
fi

"$(cd ../../../.. && pwd)/scripts/clock-unpin.sh" --check || exit 2

PG_ENV=()
if [[ -n "$NOW_IN" ]]; then
  PIN="$(printf '%s\n' "SELECT CASE
      WHEN :'pin' !~ '([+-][0-9]{2}(:?[0-9]{2})?|Z)\$' THEN 'ERR no UTC offset'
      WHEN (:'pin')::timestamptz > pg_catalog.now() THEN 'ERR in the future'
      ELSE to_char((:'pin')::timestamptz AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') END;" \
    | docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -Atq -v ON_ERROR_STOP=1 -v pin="$NOW_IN" 2>&1)" \
    || { echo "✗ --now '$NOW_IN' is not a timestamp: $PIN" >&2; exit 2; }
  if [[ ! "$PIN" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
    echo "✗ --now '$NOW_IN' refused: ${PIN#ERR } — give a PAST moment with an offset" >&2
    exit 2
  fi
  PG_ENV=(-e "PGOPTIONS=-c swimsync.now=$PIN")
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

psql_file() {
  docker exec -i ${PG_ENV[@]+"${PG_ENV[@]}"} "$DB_CONTAINER" \
    psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q < "$1"
}

psql_query() {
  docker exec -i ${PG_ENV[@]+"${PG_ENV[@]}"} "$DB_CONTAINER" \
    psql -U postgres -d postgres -v ON_ERROR_STOP=1 -At -F'|' -c "$1"
}

snapshot() {
  psql_query "
    SELECT n.nspname || '.' || c.relname,
           (xpath('/row/c/text()',
                  query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname),
                               false, true, '')))[1]::text
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'r'
      AND n.nspname IN ('public', 'auth', 'storage')
    ORDER BY 1;"
}

delta() {
  awk -F'|' '
    NR==FNR { before[$1] = $2; next }
    { d = $2 - before[$1]; if (d != 0) printf "%s %+d\n", $1, d }
  ' "$1" "$2"
}

exemption_of() {
  sed -n 's/^-- roundtrip-exempt: cross-fixture-writes *—* *//p' "$1" | head -1
}

if [[ -n "$NOW_IN" ]]; then
  if [[ "$(psql_query "SELECT app_now() = '$PIN'::timestamptz")" != t ]]; then
    echo "✗ PGOPTIONS did not pin app_now() to $PIN — the pinned roundtrip cannot say anything" >&2
    exit 2
  fi
  echo "Pinned at: $PIN  (--now '$NOW_IN', PGOPTIONS on this script's sessions only)"
fi

FIXTURES=()
for f in fixtures-*.sql; do
  case "$f" in *-teardown.sql) continue ;; esac
  if [[ -n "$ONLY" && "$f" != "fixtures-$ONLY.sql" ]]; then continue; fi
  FIXTURES+=("$f")
done

if ((${#FIXTURES[@]} == 0)); then
  echo "✗ no fixtures matched${ONLY:+ --only $ONLY}" >&2
  exit 2
fi

FAILURES=0
fail() {
  FAILURES=$((FAILURES + 1))
  echo "  ✗ $*"
}

echo "── Pass 1: isolated round-trip (${#FIXTURES[@]} fixtures) ──"
for f in "${FIXTURES[@]}"; do
  teardown="${f%.sql}-teardown.sql"
  before="$WORK/before"; after="$WORK/after"; restored="$WORK/restored"

  snapshot > "$before"

  if ! psql_file "$f" > "$WORK/apply.log" 2>&1; then
    fail "$f did not load — the fixture is broken against the current schema (§7.62)"
    sed 's/^/      /' "$WORK/apply.log" | tail -15
    psql_file "$teardown" > /dev/null 2>&1 || true
    continue
  fi

  snapshot > "$after"
  delta "$before" "$after" > "$WORK/isolated-$f.delta"

  if [[ ! -s "$WORK/isolated-$f.delta" ]]; then
    fail "$f loaded but changed NO rows — it is not seeding what it claims to"
  fi

  if ! psql_file "$f" > "$WORK/reload.log" 2>&1; then
    fail "$f refuses a second load — make each insert ON CONFLICT DO NOTHING, or WHERE NOT EXISTS on a partial index (§7.53):"
    grep -E 'ERROR|DETAIL' "$WORK/reload.log" | head -2 | sed 's/^/      /'
  else
    snapshot > "$WORK/again"
    again="$(delta "$after" "$WORK/again")"
    if [[ -n "$again" ]]; then
      fail "$f is not idempotent — a second load added rows; ON CONFLICT does not fire on a PARTIAL unique index, so use WHERE NOT EXISTS (§7.53):"
      echo "$again" | sed 's/^/      /'
    fi
  fi

  if ! psql_file "$teardown" > "$WORK/teardown.log" 2>&1; then
    fail "$teardown did not run"
    sed 's/^/      /' "$WORK/teardown.log" | tail -15
  fi

  snapshot > "$restored"
  leftover="$(delta "$before" "$restored")"
  if [[ -n "$leftover" ]]; then
    fail "$teardown did not restore the database — rows left behind:"
    echo "$leftover" | sed 's/^/      /'
  else
    printf '  ✓ %-40s %s\n' "$f" "$(tr '\n' ' ' < "$WORK/isolated-$f.delta")"
  fi
done

if ((ISOLATED_ONLY)) || [[ -n "$ONLY" ]]; then
  echo
  [[ -n "$ONLY" ]] && ((!ISOLATED_ONLY)) && \
    echo "(pass 2 skipped: it needs siblings — re-run without --only)"
  ((FAILURES == 0)) && echo "✓ pass 1 clean" || echo "✗ $FAILURES failure(s)"
  exit $((FAILURES > 0))
fi

echo
echo "── Pass 2: stacked (each fixture applied on top of the previous) ──"

STACK_BASE="$WORK/stack-base"
snapshot > "$STACK_BASE"
LOADED=()

unwind() {
  local i
  for ((i = ${#LOADED[@]} - 1; i >= 0; i--)); do
    psql_file "${LOADED[i]%.sql}-teardown.sql" > /dev/null 2>&1 || \
      echo "  ! ${LOADED[i]%.sql}-teardown.sql failed during unwind" >&2
  done
  LOADED=()
}
trap 'unwind; rm -rf "$WORK"' EXIT

for f in "${FIXTURES[@]}"; do
  before="$WORK/s-before"; after="$WORK/s-after"
  snapshot > "$before"

  LOADED+=("$f")

  if ! psql_file "$f" > "$WORK/apply.log" 2>&1; then
    fail "$f did not load on top of $((${#LOADED[@]} - 1)) sibling fixture(s) — it loads alone, so it collides with a sibling"
    sed 's/^/      /' "$WORK/apply.log" | tail -15
    continue
  fi

  snapshot > "$after"
  delta "$before" "$after" > "$WORK/stacked-$f.delta"

  if [[ ! -f "$WORK/isolated-$f.delta" ]]; then
    printf '  – %-40s skipped: no pass-1 baseline (it failed to load)\n' "$f"
  elif ! diff -q "$WORK/isolated-$f.delta" "$WORK/stacked-$f.delta" > /dev/null 2>&1; then
    reason="$(exemption_of "$f")"
    if [[ -n "$reason" ]]; then
      printf '  ⚠ %-40s writes beyond its own rows, DECLARED\n' "$f"
      echo "      reason:  $reason"
      echo "      alone:   $(tr '\n' ' ' < "$WORK/isolated-$f.delta")"
      echo "      stacked: $(tr '\n' ' ' < "$WORK/stacked-$f.delta")"
    else
      fail "$f writes rows it does not own (§7.63) — its footprint changes when siblings are present:"
      echo "      alone:   $(tr '\n' ' ' < "$WORK/isolated-$f.delta")"
      echo "      stacked: $(tr '\n' ' ' < "$WORK/stacked-$f.delta")"
      echo "      If this is deliberate AND the teardown removes the extra rows, declare it"
      echo "      in the fixture:  -- roundtrip-exempt: cross-fixture-writes — <why>"
    fi
  else
    printf '  ✓ %-40s same footprint as alone\n' "$f"
  fi
done

echo
echo "── Unwinding the stack in reverse ──"
unwind
trap 'rm -rf "$WORK"' EXIT

snapshot > "$WORK/stack-final"
stack_leftover="$(delta "$STACK_BASE" "$WORK/stack-final")"
if [[ -n "$stack_leftover" ]]; then
  fail "the stacked teardowns did not restore the database — rows left behind:"
  echo "$stack_leftover" | sed 's/^/      /'
else
  echo "  ✓ database restored to its pre-run state"
fi

echo
if ((FAILURES == 0)); then
  echo "✓ all ${#FIXTURES[@]} fixtures load, own only their own rows, and tear down clean"
  exit 0
fi
echo "✗ $FAILURES failure(s)"
exit 1
