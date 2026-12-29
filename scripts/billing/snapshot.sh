#!/usr/bin/env bash
set -euo pipefail

[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted && "$RUNNER_OS" == Linux ]] || {
  echo "Only a disposable GitHub-hosted runner can build a snapshot" >&2
  exit 2
}
[[ "$1" == live || "$1" == candidate ]] && [[ "$2" == legacy || "$2" == reviewed ]] || exit 2
trap 'echo "Snapshot failed at line $LINENO ($1, $2)" >&2' ERR
root="$PWD"
[[ "$(git rev-parse HEAD)" == "$GITHUB_SHA" ]]
live="$(git rev-parse 'refs/tags/swimsync-live^{commit}')"
git merge-base --is-ancestor "$live" "$GITHUB_SHA"
revision="$GITHUB_SHA"
if [[ "$1" == live ]]; then revision="$live"; fi
work="$(mktemp -d "$RUNNER_TEMP/billing.XXXXXXXX")"
containers="$(docker ps -aq)"
[[ -z "$containers" ]] || { echo "Runner already has containers" >&2; exit 2; }
git archive "$revision" supabase | tar -x -C "$work"
cd "$work"
[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "Singapore timezone unavailable" >&2; exit 2; }
started="$(TZ=Asia/Singapore date +%F)"
bash "$root/scripts/ci-supabase-start.sh" > "$work/stack.log" 2>&1 || {
  grep -Eo 'Applying migration [a-zA-Z0-9_]+\.sql|SQLSTATE [A-Z0-9]{5}|^::error::supabase start .*' "$work/stack.log" | tail -5 >&2 || true
  echo "Could not start the isolated database for $revision" >&2
  exit 2
}
status="$(supabase status -o json)"
export SUPABASE_URL="$(jq -er '.API_URL' <<<"$status")"
[[ "$SUPABASE_URL" == http://127.0.0.1:54321 ]]
SERVICE_ROLE_KEY="$(jq -er '.SERVICE_ROLE_KEY' <<<"$status")"
[[ -n "$SERVICE_ROLE_KEY" ]]
export SERVICE_ROLE_KEY
db=(docker exec -i supabase_db_SwimSync psql -XAtq -v ON_ERROR_STOP=1 -U postgres -d postgres)
if [[ "$2" == reviewed ]]; then
  "${db[@]}" -c 'INSERT INTO private.billing_release VALUES (true)'
fi
mode="$("${db[@]}" -c "SELECT CASE WHEN private.use_open_lessons() THEN 'reviewed' ELSE 'legacy' END")"
[[ "$mode" == "$2" ]]
cd supabase/functions/generate-invoices
deno run --allow-net=127.0.0.1:54321 --allow-env --allow-read --allow-write="$work/created.json" \
  "$root/scripts/billing/month.mjs" "$work/created.json"
unset SERVICE_ROLE_KEY
"${db[@]}" -v side="$1" -v mode="$mode" -v revision="$revision" -v today="$started" < "$root/scripts/billing/snapshot.sql" > "$work/result"
[[ "$(TZ=Asia/Singapore date +%F)" == "$started" ]]
jq -es 'if length == 2 and .[0].date then .[0] + {created: .[1]} else error("Incomplete snapshot") end' \
  "$work/result" "$work/created.json" > "$root/snapshot.json"
