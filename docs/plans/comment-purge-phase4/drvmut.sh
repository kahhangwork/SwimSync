#!/usr/bin/env bash
set -uo pipefail
label=$1 file=$2 expr=$3 marker=$4 driver=$5
R=/Users/kahhang/Documents/Code/SwimSync
S=${SCRATCH:-${TMPDIR:-/tmp}}
served() {
  local src; src=$(curl -s http://localhost:8081/ | grep -oE 'src="[^"]*\.bundle[^"]*"' | head -1 | sed 's/^src="//; s/"$//')
  [[ -n $src ]] || return 2
  local body; body=$(curl -s "http://localhost:8081${src}") || return 2
  [[ $body == *"$marker"* ]]
}
waitfor() { for _ in $(seq 1 90); do served; local r=$?; [[ $1 == in && $r == 0 ]] && return 0; [[ $1 == out && $r == 1 ]] && return 0; sleep 2; done; return 1; }
cd "$R/SwimSyncApp"
bak=$(mktemp); cp "$file" "$bak"
perl -0pi -e "$expr" "$file"
if cmp -s "$file" "$bak"; then echo "NOAPPLY  $label"; rm -f "$bak"; exit 3; fi
grep -qF "$marker" "$file" || { cp "$bak" "$file"; rm -f "$bak"; echo "NOMARKER $label"; exit 3; }
if ! waitfor in; then cp "$bak" "$file"; rm -f "$bak"; echo "NOTSERVED $label (bundle never carried $marker)"; exit 5; fi
log="$S/drv-$(echo "$label" | tr -c 'A-Za-z0-9' '_').log"
"$R/.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh" --only "$driver" >"$log" 2>&1; rc=$?
cp "$bak" "$file"; rm -f "$bak"
waitfor out || echo "  warn $label: reverted source but bundle still carries $marker"
if ((rc)); then echo "RED      $label (exit $rc) — $(grep -E '✗|FAIL' "$log" | head -2 | tr '\n' ' ' | cut -c1-200)"; else echo "GREEN!!  $label"; fi
