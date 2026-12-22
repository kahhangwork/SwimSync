#!/usr/bin/env bash
set -uo pipefail

ATTEMPTS=3
WAIT=${CI_START_WAIT:-10}
log="$(mktemp)"
trap 'rm -f "$log"' EXIT

for ((n = 1; n <= ATTEMPTS; n++)); do
  supabase start 2>&1 | tee "$log"
  rc=${PIPESTATUS[0]}
  ((rc == 0)) && exit 0
  if [[ "$(grep -cE 'address already in use|port is already allocated|Rate exceeded|toomanyrequests' "$log")" == 0 ]]; then
    echo "::error::supabase start failed, and not on a busy port or an image download limit, so it was not retried"
    exit "$rc"
  fi
  echo "::warning::supabase start hit a busy port or an image download limit (attempt $n of $ATTEMPTS). Sockets on 54320-54329:"
  ss -tanp 2>/dev/null | grep -E ':5432[0-9]\b' || echo "(none now)"
  if ((n < ATTEMPTS)); then
    supabase stop --no-backup || true
    sleep "$WAIT"
  fi
done
echo "::error::supabase start hit a busy port or an image download limit $ATTEMPTS times"
exit 1
