#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
export CLOCK="$S/clock"
cat > "$S/date" <<'STUB'
#!/usr/bin/env bash
cat "$CLOCK"
STUB
cat > "$S/sleep" <<'STUB'
#!/usr/bin/env bash
echo $(($(cat "$CLOCK") + $1)) > "$CLOCK"
STUB
cat > "$S/gh" <<'STUB'
#!/usr/bin/env bash
now=$(cat "$CLOCK")
unreachable() { echo "error connecting to api.github.com" >&2; exit 1; }
both='{"statuses":[{"context":"Vercel – swimsync-app","state":"success"},{"context":"Vercel – swimsync-admin","state":"success"}]}'
app_only='{"statuses":[{"context":"Vercel – swimsync-app","state":"success"},{"context":"Vercel – swimsync-admin","state":"pending"}]}'
cancelled='{"statuses":[{"context":"Vercel – swimsync-app","state":"failure","description":"Canceled from the Vercel Dashboard","target_url":"https://cancelled-build"},{"context":"Vercel – swimsync-admin","state":"success"}]}'
broken='{"statuses":[{"context":"Vercel – swimsync-app","state":"failure","description":"Deployment has failed"},{"context":"Vercel – swimsync-admin","state":"success"}]}'
rows() { jq -c --argjson id "$1" '[.statuses[] | select(.state=="success") | {id: $id, environment: (.context | sub("Vercel"; "Production"))}]'; }
if [[ "$*" == *"/deployments/"* ]]; then
  case "$*" in
    */11/*) echo '[{"state":"success"}]' ;;
    */12/*) echo '[{"state":"in_progress"}]' ;;
    */13/*) echo '[{"state":"failure","log_url":"https://production-log"}]' ;;
    */14/*) echo '[{"state":"inactive"},{"state":"success"}]' ;;
    *) echo '[{"state":"success"}]' ;;
  esac
  exit 0
fi
if [[ "$*" == *"/deployments?sha="* ]]; then
  sha="$*"; sha="${sha##*sha=}"; sha="${sha%%&*}"
  previews='[{"id":2,"environment":"Preview – swimsync-app"},{"id":1,"environment":"Preview – swimsync-admin"}]'
  case "$CASE" in
    deployments-down) unreachable ;;
    preview-first) if ((now < 1100)); then echo "$previews"; exit 0; elif ((now < 1200)); then id=12; else id=11; fi ;;
    preview-only) rows 11 <<<"$app_only"; exit 0 ;;
    production-broken|cancelled-production-broken) id=13; rows() { jq -c '[{id: 13, environment: "Production – swimsync-app"}]'; } ;;
    production-running) if ((now < 1300)); then id=12; else id=11; fi; rows() { jq -c --argjson id "$id" '[.statuses[] | {id: $id, environment: (.context | sub("Vercel"; "Production"))}]'; } ;;
    cancelled-newer-failed) if [[ "$sha" == aaaaaaaaaa || "$sha" == bbbbbbbbbb ]]; then echo '[{"id":13,"environment":"Production – swimsync-app"}]'; exit 0; fi; id=11 ;;
    production-replaced) id=14 ;;
    cancelled-newer-preview) [[ "$sha" == bbbbbbbbbb ]] && { echo "$previews"; exit 0; }; id=11 ;;
    *) id=11 ;;
  esac
  "$0" api "repos/{owner}/{repo}/commits/$sha/status" | rows "$id" | jq -c --argjson p "$previews" '$p + .'
  exit 0
fi
if [[ "$*" == *"/compare/"* ]]; then
  case "$CASE" in
    cancelled-alone) echo '{"status":"identical","commits":[]}' ;;
    cancelled-diverged) echo '{"status":"diverged","commits":[{"sha":"bbbbbbbbbb"}]}' ;;
    *) echo '{"status":"ahead","commits":[{"sha":"aaaaaaaaaa"},{"sha":"bbbbbbbbbb"}]}' ;;
  esac
  exit 0
fi
if [[ "$*" == *"/commits/aaaaaaaaaa/"* ]]; then
  if [[ "$CASE" == cancelled-older-live ]]; then echo "$both"; else echo "$cancelled"; fi
  exit 0
fi
if [[ "$*" == *"/commits/bbbbbbbbbb/"* ]]; then
  case "$CASE" in
    cancelled-newer-broken|cancelled-older-live) echo "$broken" ;;
    cancelled-newer-building) if ((now < 1200)); then echo '{"statuses":[]}'; else echo "$both"; fi ;;
    cancelled-newer-stuck) echo '{"statuses":[{"context":"Vercel – swimsync-app","state":"pending"}]}' ;;
    *) echo "$both" ;;
  esac
  exit 0
fi
if [[ "$1" == run ]]; then
  case "$CASE" in
    ci-down) unreachable ;;
    ci-none) exit 0 ;;
    ci-blip) ((now < 1200)) && unreachable ;;
    ci-pull-request-first) [[ "$*" == *"--branch main"* && "$*" == *"--event push"* ]] || { echo "completed success https://pull-request-checks"; exit 0; } ;;
  esac
  echo "completed success https://ci"; exit 0
fi
case "$CASE" in
  down) unreachable ;;
  http-502) echo "gh: Server Error (HTTP 502)" >&2; exit 1 ;;
  blip) ((now < 1200)) && unreachable; echo "$both" ;;
  blip-then-none) ((now < 1200)) && unreachable; echo '{"statuses":[]}' ;;
  drops) ((now < 1200)) || unreachable; echo "$app_only" ;;
  warns) echo "A new release of gh is available" >&2; echo "$both" ;;
  no-status) echo '{"statuses":[]}' ;;
  wrong-sha) echo '{"message":"No commit found"}'; echo "gh: No commit found for SHA (HTTP 422)" >&2; exit 1 ;;
  preview-cancelled-first) if ((now < 1100)); then echo "$cancelled"; else echo "$both"; fi ;;
  preview-broken-first) if ((now < 1100)); then echo "$broken"; else echo "$both"; fi ;;
  cancelled*) echo "$cancelled" ;;
  broken) echo "$broken" ;;
  production-running) if ((now < 1300)); then echo "$broken"; else echo "$both"; fi ;;
  *) echo "$both" ;;
esac
STUB
chmod +x "$S/date" "$S/sleep" "$S/gh"
pass=0; fail=0
t() {
  local out rc
  echo 1000 > "$CLOCK"
  out="$(CASE="$1" PATH="$S:$PATH" "$ROOT/scripts/watch-deploy.sh" HEAD 2>&1)"; rc=$?
  if [[ $rc == "$2" && "$out" == *"$3"* ]]; then pass=$((pass + 1))
  else fail=$((fail + 1)); printf 'FAIL %s: want exit %s saying "%s", got exit %s after %ss:\n%s\n' "$1" "$2" "$3" "$rc" "$(($(cat "$CLOCK") - 1000))" "$out"; fi
}
t ok 0 'CI  success'
t warns 0 'CI  success'
t down 2 'cannot say: GitHub API unreachable for 300s (error connecting to api.github.com)'
t http-502 2 'cannot say: GitHub API unreachable'
t blip 0 'CI  success'
t blip-then-none 2 'no Vercel status'
t drops 2 'cannot say: GitHub API unreachable'
t no-status 2 'no Vercel status'
t wrong-sha 2 'no Vercel status'
t ci-down 2 'cannot say: GitHub API unreachable'
t ci-none 2 'no CI run found'
t ci-blip 0 'CI  success'
t ci-pull-request-first 0 '— https://ci'
t broken 1 'FAIL  Vercel – swimsync-app: failure'
t broken 1 'may be the preview build'
t preview-first 0 'swimsync-admin: success on '"$(git -C "$ROOT" rev-parse HEAD | cut -c1-7)"' (200s)'
t preview-only 2 'no successful Production deployment seen for swimsync-admin'
t preview-broken-first 0 'swimsync-app: success'
t preview-cancelled-first 0 'swimsync-app: success'
t production-broken 1 'failure on '"$(git -C "$ROOT" rev-parse HEAD | cut -c1-7)"' — https://production-log'
t production-running 0 'swimsync-app: success'
t cancelled-production-broken 1 '— https://production-log'
t production-replaced 0 'CI  success'
t deployments-down 2 'no successful Production deployment seen for swimsync-app swimsync-admin'
t cancelled 0 'superseded by bbbbbbb'
t cancelled-older-live 0 'superseded by aaaaaaa'
t cancelled-newer-building 0 'superseded by bbbbbbb'
t cancelled-newer-preview 2 'Vercel still not done'
t cancelled-newer-stuck 2 'Vercel still not done'
t cancelled-newer-broken 1 'FAIL  Vercel – swimsync-app: cancelled'
t cancelled-newer-failed 1 '— https://cancelled-build'
t cancelled-alone 1 'FAIL  Vercel – swimsync-app: cancelled'
t cancelled-diverged 1 'FAIL  Vercel – swimsync-app: cancelled'
echo "watch-deploy: $pass passed, $fail failed"
((fail == 0))
