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
if [[ "$1" == run ]]; then
  case "$CASE" in
    ci-down) unreachable ;;
    ci-none) exit 0 ;;
    ci-blip) ((now < 1200)) && unreachable ;;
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
echo "watch-deploy: $pass passed, $fail failed"
((fail == 0))
