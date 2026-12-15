#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/pgtap-pin.sh
source "$ROOT/scripts/lib/pgtap-pin.sh"

floor_of() {
  local y m
  y=$((10#${1%%-*})); m=$((10#${1#*-}))
  m=$((m - 1))
  if ((m == 0)); then m=12; y=$((y - 1)); fi
  printf '%04d-%02d-01' "$y" "$m"
}

for pair in 2026-01:2025-12-01 2026-08:2026-07-01 2026-09:2026-08-01 \
            2026-10:2026-09-01 2027-01:2026-12-01; do
  got=$(floor_of "${pair%%:*}")
  if [[ "$got" != "${pair#*:}" ]]; then
    echo "✗ check-test-dates self-test: floor_of ${pair%%:*} gave $got, want ${pair#*:}" >&2
    exit 2
  fi
done

if [[ -n "${CHECK_TEST_DATES_FLOOR:-}" ]]; then
  if [[ -n "${CI:-}" ]]; then
    echo "✗ CHECK_TEST_DATES_FLOOR is set under CI — the override is for local proofs only" >&2
    exit 2
  fi
  if ! [[ "$CHECK_TEST_DATES_FLOOR" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]]; then
    echo "✗ CHECK_TEST_DATES_FLOOR must be YYYY-MM-DD, got '$CHECK_TEST_DATES_FLOOR'" >&2
    exit 2
  fi
  FLOOR="$CHECK_TEST_DATES_FLOOR"
  echo "FLOOR OVERRIDDEN → $FLOOR"
else
  if [[ "$(TZ=Asia/Singapore date +%z)" != "+0800" ]]; then
    echo "✗ TZ=Asia/Singapore does not resolve to +0800 here — install tzdata" >&2
    exit 2
  fi
  FLOOR=$(floor_of "$(TZ=Asia/Singapore date +%Y-%m)")
fi

DEFAULT_SCAN=1
if (($# > 0)); then
  DEFAULT_SCAN=0
  FILES=("$@")
else
  FILES=("$ROOT"/supabase/tests/*.sql "$ROOT"/.claude/skills/run-ui-playwright/drivers/fixtures-*.sql)
fi

P=0; F=0; L=0; E=0; K=0; hits=""
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ no such file: $f" >&2; exit 2; }
  case "$f" in
    *supabase/tests/*) P=$((P + 1))
      if pgtap_pinned "$f"; then K=$((K + 1)); continue; fi ;;
    *) F=$((F + 1)) ;;
  esac
  ok_lines=" $(grep -nE -- '-- date-literal-ok:[[:space:]]*[^[:space:]]' "$f" | cut -d: -f1 | tr '\n' ' ' || true) "
  matches=$(sed 's/--.*$//' "$f" | grep -noE "'[0-9]{4}-[0-9]{2}(-[0-9]{2}['T ]|')" || true)
  [[ -z "$matches" ]] && continue
  while IFS= read -r m; do
    n=${m%%:*}; lit=${m#*:}; lit=${lit:1}; lit=${lit%?}
    case "$lit" in
      ????-??-??) d=$lit ;;
      *) d="${lit:0:7}-01" ;;
    esac
    L=$((L + 1))
    [[ "$d" < "$FLOOR" ]] && continue
    case "$ok_lines" in
      *" $n "*) E=$((E + 1)) ;;
      *) hits+="    ${f#"$ROOT"/}:$n: ${lit}"$'\n' ;;
    esac
  done <<< "$matches"
done

echo "scanned $P pgTAP ($K clock-pinned, skipped) + $F fixture files, $L literals, $E exemptions, floor $FLOOR"

if ((DEFAULT_SCAN)) && { ((P < 80)) || ((F < 40)) || ((L == 0)); }; then
  echo "✗ scanned too little (need ≥80 pgTAP, ≥40 fixtures, >0 literals) — the check is broken" >&2
  exit 2
fi

if [[ -n "$hits" ]]; then
  echo "✗ literal date(s) the marking floor ($FLOOR) has not passed yet — each will expire:"
  printf '%s' "$hits"
  cat <<'MSG'

A literal date that passes through a guard stops working the day the floor (the
1st of last month, SGT) passes it (§7.303). Either:
  - DERIVE it from the floor — a `td` temp table built from session_window_start(),
    as in supabase/tests/trial_onboarding.test.sql (GRANT SELECT to authenticated
    when probes run as that role); or
  - if nothing on its path gates on a clock (read every function with
    pg_get_functiondef — superuser insert past a role-gated guard, pure function),
    end the line with:   -- date-literal-ok: <the gate that makes it safe>
MSG
  exit 1
fi

echo "✓ no test or fixture holds a literal date the floor has not passed"
