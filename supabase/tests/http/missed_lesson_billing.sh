#!/usr/bin/env bash
set -euo pipefail

if (( $# > 1 )) || [[ $# == 1 && "$1" != "--pilot" ]] || [[ $# == 0 && -n "${FAMILY_SEED+x}" ]]; then
  echo "Usage: $0 [--pilot] (FAMILY_SEED requires --pilot)" >&2
  exit 2
fi

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "missed_lesson_billing: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

eval "$(cd "$ROOT" && supabase status -o env 2>/dev/null | grep -E '^(API_URL|SERVICE_ROLE_KEY)=')"
export SUPABASE_URL="${SUPABASE_URL:-$API_URL}" SERVICE_ROLE_KEY DB_CONTAINER
case "$SUPABASE_URL" in http://127.0.0.1:* | http://localhost:*) ;; *) echo "missed_lesson_billing: refuses $SUPABASE_URL, it is not local"; exit 1 ;; esac

tests=("$ROOT/supabase/tests/http/missed_lesson_billing.ts")
if [[ "${1:-}" == "--pilot" ]]; then
  tests+=("$ROOT/supabase/tests/http/family_billing.ts")
fi
deno test --allow-net --allow-env --allow-read --allow-run=docker "${tests[@]}"
