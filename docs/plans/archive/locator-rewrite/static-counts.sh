#!/usr/bin/env bash
set -euo pipefail
D="${1:-.claude/skills/run-ui-playwright/drivers}"
printf 'driver\tcheck\toutcome_waits\tincludeHidden\toptional_true\tcatch_arrow\tnot_found\n'
for f in "$D"/verify-*.mjs; do
  n=$(basename "$f" .mjs); n=${n#verify-}
  c() { grep -oE "$1" "$f" | wc -l | tr -d ' '; }
  printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\n' "$n" \
    "$(c '\bcheck\(')" "$(c 'untilText\(|settles\(|pollUntil\(')" \
    "$(c 'includeHidden')" "$(c 'optional:[[:space:]]*true')" \
    "$(c '\.catch\(\(\) =>')" "$(c 'NOT FOUND')"
done
