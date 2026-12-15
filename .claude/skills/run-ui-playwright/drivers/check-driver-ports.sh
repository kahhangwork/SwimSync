#!/usr/bin/env bash

set -euo pipefail
cd "$(dirname "$0")"

hits=$(grep -nE '(localhost|127\.0\.0\.1):(3[0-9]{3}|80[0-9]{2})([^0-9]|$)' -- *.mjs \
  | grep -v '^lib\.mjs:' \
  | grep -vE '^[^:]+:[0-9]+:[[:space:]]*//' || true)

if [[ -n "$hits" ]]; then
  echo "✗ driver(s) hardcode a port:"
  echo "$hits" | sed 's/^/    /'
  cat <<'MSG'

Import the base URL from lib.mjs instead — it reads ADMIN_URL / EXPO_URL, so a
worktree on its own ports drives its OWN build:
  import { ADMIN, EXPO } from "./lib.mjs";
  await page.goto(`${ADMIN}/students`);
MSG
  exit 1
fi

echo "✓ no driver hardcodes a port (all read ADMIN / EXPO from lib.mjs)"
