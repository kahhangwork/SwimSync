#!/usr/bin/env bash
set -uo pipefail
file=$1 expr=$2 test=$3 name=$4 label=$5
cd /Users/kahhang/Documents/Code/SwimSync/SwimSyncAdmin
bak=$(mktemp); cp "$file" "$bak"
perl -0pi -e "$expr" "$file"
if cmp -s "$file" "$bak"; then echo "NOAPPLY  $label"; rm -f "$bak"; exit 3; fi
base=$(cd /Users/kahhang/Documents/Code/SwimSync/SwimSyncAdmin && npx vitest run "$test" -t "$name" 2>&1); brc=$?
cp "$bak" "$file"
pre=$(npx vitest run "$test" -t "$name" 2>&1); prc=$?
rm -f "$bak"
ran=$(grep -oE 'Tests +[0-9]+ (failed|passed).*' <<<"$pre" | head -1)
if ((prc)); then echo "BASELINE-RED $label ($ran)"; exit 4; fi
grep -qE 'Tests +.*[1-9][0-9]* passed' <<<"$pre" || { echo "NOTEST   $label (pattern matched nothing: $ran)"; exit 5; }
if ((brc == 0)); then echo "GREEN!!  $label"; exit 1; fi
if grep -qE 'SyntaxError|Cannot find module|is not defined|Test suite failed to run' <<<"$base"; then echo "BROKE    $label (suite did not run — mutation invalid)"; exit 6; fi
echo "RED      $label ($(grep -oE 'Tests +[0-9]+ (failed|passed).*' <<<"$base" | head -1))"
