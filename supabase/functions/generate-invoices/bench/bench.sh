#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../../../.. && pwd)"
eval "$(cd "$ROOT" && supabase status -o env 2>/dev/null)"
export SUPABASE_URL="${API_URL}" SERVICE_ROLE_KEY
exec deno run --allow-net --allow-env --allow-read --allow-write run.ts
