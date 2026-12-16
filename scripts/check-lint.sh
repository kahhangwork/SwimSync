#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -d "$ROOT/tools/eslint/node_modules/eslint" ]] || { echo "✗ tools/eslint/node_modules is missing — npm ci --prefix tools/eslint" >&2; exit 2; }
exec node "$ROOT/scripts/lib/lint.mjs" "$@"
