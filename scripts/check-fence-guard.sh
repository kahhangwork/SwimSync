#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -d "$ROOT/tools/eslint/node_modules/@typescript-eslint/parser" ]] || { echo "✗ tools/eslint/node_modules is missing — npm ci --prefix tools/eslint" >&2; exit 2; }
exec node "$ROOT/scripts/lib/fence-guard.mjs" diff "${RATCHET_BASE:-origin/main}" HEAD
