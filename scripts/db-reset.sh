#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
[[ ! -e "$ROOT/.git/swimsync-candidate" ]] || { echo "Isolated candidate: shared stack forbidden" >&2; exit 2; }

(($# == 0)) || { echo "usage: scripts/db-reset.sh   (local stack only; no arguments)" >&2; exit 2; }

API_URL="$(supabase status -o env 2>/dev/null | grep '^API_URL=' | cut -d'"' -f2 || true)"
[[ "$API_URL" == http://127.0.0.1:* || "$API_URL" == http://localhost:* ]] \
  || { echo "✗ API_URL='$API_URL' is not a local stack — refusing" >&2; exit 2; }

supabase db reset

KONG="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_kong_SwimSync' || true)"
[[ -n "$KONG" ]] || { echo "✗ no running supabase_kong_SwimSync container after the reset" >&2; exit 1; }
docker restart "$KONG" > /dev/null

code=000
for ((i = 0; i < 60; i++)); do
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$API_URL/auth/v1/health" || true)"
  [[ "$code" == "200" || "$code" == "401" ]] && { echo "✓ reset, kong restarted, auth answers through kong ($code)"; exit 0; }
  sleep 2
done
echo "✗ auth never came back through kong (last code: $code) — supabase stop && supabase start" >&2
exit 1
