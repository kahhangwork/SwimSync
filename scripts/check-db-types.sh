#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=lib/db-types.sh
source "$ROOT/scripts/lib/db-types.sh"

versions() {
  echo "  CLI: local $(db_types_local_cli || true) · pinned in ci.yml $(db_types_pinned_cli "$ROOT" 2>/dev/null || echo '?')" >&2
}

db_types_require_cli "$ROOT" || { versions; exit 1; }
db_types_require_migration_sync "$ROOT" || exit 1

tmp=$(mktemp)
trap 'rm -f "$tmp" "$tmp.diff"' EXIT
db_types_generate "$ROOT" "$tmp" || { versions; exit 2; }

stale=0
for t in "${DB_TYPES_TARGETS[@]}"; do
  if [[ ! -f "$ROOT/$t" ]]; then
    echo "✗ G5: $t is missing" >&2; stale=1; continue
  fi
  if ! diff -u "$ROOT/$t" "$tmp" >"$tmp.diff"; then
    echo "✗ G5: $t does not match the schema:" >&2
    head -40 "$tmp.diff" >&2
    stale=1
  fi
done

if ((stale)); then
  echo "" >&2
  echo "  run scripts/gen-db-types.sh and commit (in the same commit as the migration)." >&2
  versions
  exit 1
fi
echo "✓ G5: all ${#DB_TYPES_TARGETS[@]} database.types.ts match the local schema"

src="$ROOT/$DB_OVERRIDES_SOURCE"; fn="$ROOT/$DB_OVERRIDES_FUNCTIONS"
[[ -f "$fn" ]] || { echo "✗ G5: $DB_OVERRIDES_FUNCTIONS is missing" >&2; exit 1; }
[[ $(grep -cF "$DB_OVERRIDES_IMPORT_FROM" "$src") == 1 ]] ||
  { echo "✗ G5: $DB_OVERRIDES_SOURCE must contain exactly one \`$DB_OVERRIDES_IMPORT_FROM\` line" >&2; exit 2; }
if ! diff -u <(awk -v from="$DB_OVERRIDES_IMPORT_FROM" -v to="$DB_OVERRIDES_IMPORT_TO" \
      '{ i = index($0, from); if (i) $0 = substr($0, 1, i - 1) to substr($0, i + length(from)); print }' "$src") \
    "$fn" >"$tmp.diff"; then
  echo "✗ G5: $DB_OVERRIDES_FUNCTIONS differs from $DB_OVERRIDES_SOURCE beyond the .ts import:" >&2
  head -40 "$tmp.diff" >&2
  echo "  Edit the app copies, then regenerate this one: sed 's#$DB_OVERRIDES_IMPORT_FROM#$DB_OVERRIDES_IMPORT_TO#'" >&2
  exit 1
fi
echo "✓ G5: $DB_OVERRIDES_FUNCTIONS = $DB_OVERRIDES_SOURCE (one import line made Deno-resolvable)"

"$ROOT/scripts/check-db-overrides.sh"
