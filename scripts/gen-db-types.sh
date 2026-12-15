#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/db-types.sh
source "$ROOT/scripts/lib/db-types.sh"

if [[ "$(git -C "$ROOT" rev-parse --git-dir)" != "$(git -C "$ROOT" rev-parse --git-common-dir)" ]]; then
  echo "✗ this is a worktree — only the root checkout regenerates database types (§7.347)." >&2
  echo "  Ask the root session to run scripts/gen-db-types.sh and commit; then merge main." >&2
  exit 1
fi

db_types_require_cli "$ROOT"
db_types_require_migration_sync "$ROOT"

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
db_types_generate "$ROOT" "$tmp"
for t in "${DB_TYPES_TARGETS[@]}"; do
  cp "$tmp" "$ROOT/$t"
  echo "✓ wrote $t"
done
