#!/usr/bin/env bash
set -uo pipefail
label=$1 test=$2 name=$3 mut=$4
T=/Users/kahhang/Documents/Code/SwimSync/supabase/tests/$test
run() { { printf 'BEGIN;\nCREATE EXTENSION IF NOT EXISTS pgtap WITH SCHEMA extensions;\nSET search_path TO public, extensions;\n'; cat "$1"; printf '\n'; cat "$T"; } | docker exec -i supabase_db_SwimSync psql -U postgres -d postgres -X -q -At 2>&1; }
empty=$(mktemp); base=$(run "$empty"); rm -f "$empty"
line=$(grep -F -- "$name" <<<"$base" | grep -E '^(not )?ok ' | head -1)
[[ $line == ok* ]] || { echo "BASELINE? $label :: ${line:-assertion not found}"; exit 4; }
out=$(run "$mut")
grep -qiE 'ERROR' <<<"$(head -c 4000 <<<"$out" | grep -v -E '^(not )?ok |^#')" && grep -m1 -i 'ERROR' <<<"$out" | sed "s/^/  note $label: /"
mline=$(grep -F -- "$name" <<<"$out" | grep -E '^(not )?ok ' | head -1)
case "$mline" in
  not\ ok*) echo "RED      $label" ;;
  ok*)      echo "GREEN!!  $label" ;;
  *)        echo "BROKE    $label (assertion did not run)" ;;
esac
