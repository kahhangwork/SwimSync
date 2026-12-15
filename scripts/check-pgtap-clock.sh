#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/pgtap-pin.sh
source "$ROOT/scripts/lib/pgtap-pin.sh"

DEFAULT_SCAN=1
if (($# > 0)); then
  DEFAULT_SCAN=0
  FILES=("$@")
else
  FILES=("$ROOT"/supabase/tests/*.test.sql)
fi

T=0; HIT=0; OK=0; FREE=0; NONE=0; bad=""; list=""
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ no such file: $f" >&2; exit 2; }
  T=$((T + 1))
  rel=${f#"$ROOT"/}
  if pgtap_clock_free_empty "$f"; then
    bad+="    $rel:0: '-- clock-free:' with no reason"$'\n'
    continue
  fi
  if pgtap_clock_free "$f"; then FREE=$((FREE + 1)); continue; fi
  if ! pgtap_needs_pin "$f"; then NONE=$((NONE + 1)); continue; fi
  HIT=$((HIT + 1)); list+="    $rel"$'\n'
  errs=$(pgtap_pin_errors "$f")
  if [[ -z "$errs" ]]; then OK=$((OK + 1)); continue; fi
  [[ -n "${G1_VERBOSE:-}" ]] || errs=$(head -1 <<< "$errs")
  while IFS= read -r e; do bad+="    $rel:$e"$'\n'; done <<< "$errs"
done

echo "scanned $T pgTAP files: $HIT need the pin ($OK pinned), $FREE clock-free, $NONE date-free"
[[ -n "${G1_LIST:-}" ]] && printf 'hit list:\n%s' "$list"

if ((DEFAULT_SCAN)) && { ((T < 80)) || ((HIT == 0)); }; then
  echo "✗ scanned too little (need ≥80 pgTAP files and >0 hits) — the check is broken" >&2
  exit 2
fi

if [[ -n "$bad" ]]; then
  echo "✗ pgTAP file(s) on the real clock, or pinned in the wrong form:"
  printf '%s' "$bad"
  cat <<'MSG'

Pin the clock, exactly this way (scripts/lib/pgtap-pin.sh has the full form):
  BEGIN;
  SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);
  CREATE EXTENSION IF NOT EXISTS pgtap;
  SELECT plan(N);
  SELECT is(app_today(), '2026-09-15'::date, 'clock pinned');
then read app_now()/app_today() or literals — no raw now()/CURRENT_DATE — unless
the line is a pure audit stamp marked `-- clock: stamp`. A file that tests the
clock itself opts out with a line `-- clock-free: <reason>`.
MSG
  exit 1
fi

echo "✓ every pgTAP file that touches a date pins the clock"
