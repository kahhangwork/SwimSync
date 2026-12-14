#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

pattern='aside a(\[href\])?["'"'"'`]'
hits=$(grep -nE "$pattern" -- verify-*.mjs example-*.mjs _TEMPLATE.mjs 2>/dev/null \
  | grep -vE '^[^:]+:[0-9]+:[[:space:]]*//' || true)

canary=$(printf '%s\n' 'const hrefs = await page.locator("aside a[href]").evaluateAll(f);' | grep -cE "$pattern" || true)
if [[ "$canary" != "1" ]]; then
  echo "✗ check-sidebar-reads.sh: the pattern no longer matches its canary" >&2
  exit 2
fi

if [[ -n "$hits" ]]; then
  echo "✗ driver(s) read the admin sidebar's links directly:"
  echo "$hits" | sed 's/^/    /'
  cat <<'MSG'

A collapsed group renders no links, so an "absent from the sidebar" check passes
vacuously (§7.322). Read them through lib.mjs, which opens every group first:
  import { sidebarLinks } from "./lib.mjs";
  const hrefs = await sidebarLinks(page);
Clicking one named link (aside a[href="/students"]) is fine.
MSG
  exit 1
fi

echo "✓ no driver reads the sidebar's links except through sidebarLinks()"
