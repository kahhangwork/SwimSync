#!/usr/bin/env bash
set -euo pipefail

sql="${1:-}"
if [[ -z "$sql" ]]; then
  echo "usage: $0 \"<one SELECT statement>\"" >&2
  exit 2
fi
if [[ "$sql" == *";"* ]]; then
  echo "refused: one statement only (no ';')" >&2
  exit 2
fi

cd "$(dirname "$0")/.."
exec supabase db query --read-only "$sql" --remote
