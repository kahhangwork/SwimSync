#!/usr/bin/env bash

set -euo pipefail
cd "$(dirname "$0")"
FLOORS=driver-check-floors.tsv

score() {
  { grep -E '^(=== )?[0-9]+/[0-9]+ (checks )?passed|^[0-9]+ passed, [0-9]+ failed' "$1" || true; } | tail -1 \
    | sed -nE 's#^(=== )?([0-9]+/[0-9]+) .*#\2#p; s#^([0-9]+ passed, [0-9]+ failed).*#\1#p'
}

verdict() {
  local name="$1" got floor
  got="$(score "$2" | sed -E 's#^([0-9]+).*#\1#')"
  floor="$(awk -F'\t' -v d="$name" '$1 == d { print $2 }' "$FLOORS")"
  if [[ -z "$got" ]]; then
    echo "printed no check total, so nothing shows that its checks ran"; return 1
  fi
  if [[ -z "$floor" ]]; then
    echo "has no floor: add the row $name, tab, $got to driver-check-floors.tsv"; return 1
  fi
  if ((got < floor)); then
    echo "$got checks passed, floor $floor: $((floor - got)) lost. Restore them, or lower the floor in the commit that removes them"; return 1
  fi
  if ((got > floor)); then
    echo "$got checks passed, floor $floor: raise the floor to $got in driver-check-floors.tsv"
  fi
}

own_count() {
  local name="$1" file="$2" own floor
  grep -q 'EXPECTED_CHECKS' "$file" || return 0
  own="$(sed -nE 's/^const EXPECTED_CHECKS = ([0-9]+);$/\1/p' "$file")"
  floor="$(awk -F'\t' -v d="$name" '$1 == d { print $2 }' "$FLOORS")"
  if [[ ! "$own" =~ ^[0-9]+$ ]]; then
    echo "$name: write its count once, as: const EXPECTED_CHECKS = $floor;"; return 1
  fi
  if grep -qE 'EXPECTED_CHECKS *[-+*/]|[0-9] *[-+*/] *EXPECTED_CHECKS' "$file"; then
    echo "$name: compares with EXPECTED_CHECKS plus or minus something. Put the real total in EXPECTED_CHECKS"; return 1
  fi
  if [[ "$own" != "$floor" ]]; then
    echo "$name: EXPECTED_CHECKS is $own in the driver but its floor is $floor. Set both to the total a run prints"; return 1
  fi
}

selftest() {
  local tmp rc want name body out FLOORS
  tmp="$(mktemp -d)"
  FLOORS="$tmp/floors"
  printf 'a\t5\n' > "$FLOORS"
  while IFS='|' read -r want name body; do
    printf '%b\n' "$body" > "$tmp/log"
    rc=0
    out="$(verdict "$name" "$tmp/log")" || rc=1
    case "$want" in
      pass) [[ $rc == 0 && -z "$out" ]] ;;
      raise) [[ $rc == 0 && "$out" == *"raise the floor to 6"* ]] ;;
      red) [[ $rc == 1 && -n "$out" ]] ;;
    esac || { echo "✗ check-driver-floors self-test: wanted $want for '$body', got rc=$rc '$out'" >&2; rm -rf "$tmp"; exit 2; }
  done <<'CASES'
pass|a|5/5 checks passed
pass|a|=== 5/5 checks passed ===
pass|a|5/5 passed
pass|a|5 passed, 0 failed  (2/2 tables measured)
pass|a|5/5 checks passed\nscreenshots 1/9
raise|a|6/6 checks passed
red|a|4/4 checks passed
red|a|4/5 checks passed
red|a|4 passed, 0 failed  (9/9 tables measured)
red|a|on 12/16 the page opened
red|b|5/5 checks passed
CASES
  while IFS='|' read -r want body; do
    printf '%b\n' "$body" > "$tmp/driver"
    rc=0
    out="$(own_count a "$tmp/driver")" || rc=1
    case "$want" in
      pass) [[ $rc == 0 && -z "$out" ]] ;;
      red) [[ $rc == 1 && -n "$out" ]] ;;
    esac || { echo "✗ check-driver-floors self-test: wanted $want for '$body', got rc=$rc '$out'" >&2; rm -rf "$tmp"; exit 2; }
  done <<'CASES'
pass|const passed = 5;
pass|const EXPECTED_CHECKS = 5;\nif (n !== EXPECTED_CHECKS) fail();
red|const EXPECTED_CHECKS = 4;
red|const EXPECTED_CHECKS = 6;
red|const EXPECTED_CHECKS = 5;\nif (n !== EXPECTED_CHECKS + 1) fail();
red|const EXPECTED_CHECKS = 5;\nif (n !== 1 + EXPECTED_CHECKS) fail();
red|let EXPECTED_CHECKS = 5;
red|const EXPECTED_CHECKS = 5;\nconst EXPECTED_CHECKS = 5;
CASES
  rm -rf "$tmp"
}

case "${1:-}" in
  --score) score "$2"; exit 0 ;;
  --verdict) verdict "$2" "$3"; exit $? ;;
  "") ;;
  *) echo "usage: check-driver-floors.sh [--score <log> | --verdict <driver> <log>]" >&2; exit 2 ;;
esac

selftest

bad="$(grep -vnE $'^[a-z0-9-]+\t[1-9][0-9]*$' "$FLOORS" || true)"
if [[ -n "$bad" ]]; then
  echo "✗ $FLOORS: every line is driver, tab, floor (1 or more):"
  sed 's/^/    /' <<<"$bad"
  exit 1
fi

drivers="$(for f in verify-*.mjs; do f="${f#verify-}"; echo "${f%.mjs}"; done | LC_ALL=C sort)"
n="$(wc -l <<<"$drivers" | tr -d ' ')"
((n >= 70)) || { echo "✗ found $n drivers (need ≥70) — the check is broken" >&2; exit 2; }

drift="$(diff <(echo "$drivers") <(cut -f1 "$FLOORS") || true)"
if [[ -n "$drift" ]]; then
  echo "✗ $FLOORS does not list each driver once, in LC_ALL=C order:"
  sed -nE 's/^< (.*)/    missing: \1/p; s/^> (.*)/    extra or out of order: \1/p' <<<"$drift"
  echo "  A new driver's floor is the total its first run prints (run-all-drivers.sh --only <driver>)."
  exit 1
fi

mismatch="$(for f in verify-*.mjs; do name="${f#verify-}"; own_count "${name%.mjs}" "$f" || true; done)"
if [[ -n "$mismatch" ]]; then
  echo "✗ a driver's own count and its floor in $FLOORS disagree:"
  sed 's/^/    /' <<<"$mismatch"
  exit 1
fi

noexit="$(grep -L 'process\.exit(' verify-*.mjs selftest-lib.mjs || true)"
if [[ -n "$noexit" ]]; then
  echo "✗ these never call process.exit(), so a Chrome connection that stays open holds them until the timeout — end the file with process.exit();"
  sed 's/^/    /' <<<"$noexit"
  exit 1
fi
echo "✓ all $n drivers have a check-total floor, agree with it and call process.exit()"
