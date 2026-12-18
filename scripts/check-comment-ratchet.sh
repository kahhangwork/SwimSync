#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -d "$ROOT/tools/eslint/node_modules/@typescript-eslint/parser" ]] || { echo "✗ tools/eslint/node_modules is missing — npm ci --prefix tools/eslint" >&2; exit 2; }
if [[ "${1:-}" == --staged ]]; then
  base="${RATCHET_BASE:-$(git -C "$ROOT" merge-base origin/main HEAD 2>/dev/null || echo HEAD)}"
  head="$(git -C "$ROOT" write-tree)"
  exec node "$ROOT/scripts/lib/comment-ratchet.mjs" "$base" "$head"
fi
exec node "$ROOT/scripts/lib/comment-ratchet.mjs" "${RATCHET_BASE:-origin/main}" HEAD
