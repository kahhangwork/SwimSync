#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
[[ -d "$ROOT/tools/eslint/node_modules/eslint" ]] || { echo "✗ tools/eslint/node_modules is missing — npm ci --prefix tools/eslint" >&2; exit 2; }
if [[ -z "${GITHUB_ACTIONS:-}" && "$(git -C "$ROOT" config core.hooksPath || true)" != ".githooks" ]]; then
  echo "✗ the pre-commit hook is off in this clone — git config core.hooksPath .githooks" >&2
  exit 2
fi
exec node "$ROOT/scripts/lib/no-comments.mjs" "$@"
