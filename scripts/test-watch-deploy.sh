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
cat > "$S/curl" <<'STUB'
#!/usr/bin/env bash
now=$(cat "$CLOCK")
new="${*: -1}"; site="${new%%/build.txt*}"; new="${new##*\?}"
old=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
later=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
echo "$site" >> "$CLOCK.sites"
if [[ "${*: -1}" == *.js ]]; then
  case "$CASE:$*" in
    script-dies-later:*https://app.swimchapter.com/*) ((now >= 1100 && now < 1200)) && exit 22 ;;
    script-late:*https://app.swimchapter.com/*) ((now < 1100)) && exit 22 ;;
    script-never:*https://app.swimchapter.com/*) exit 22 ;;
    script-is-a-page:*https://app.swimchapter.com/*) echo "0.1|900|ray1|text/html; charset=utf-8"; exit 0 ;;
    script-empty:*https://app.swimchapter.com/*) echo "0.1|0|ray1|application/javascript"; exit 0 ;;
    script-cut-off:*https://app.swimchapter.com/*) echo "30.0|900|ray1|application/javascript"; exit 28 ;;
    script-slow:*https://app.swimchapter.com/*) echo "11.4|900|ray1|application/javascript; charset=utf-8"; exit 0 ;;
  esac
  echo "0.2|900|ray1|text/javascript"; exit 0
fi
[[ "$CASE" == no-scripts && "${*: -1}" == https://app.swimchapter.com/ ]] && { echo '<html><body></body></html>'; exit 0; }
if [[ "${*: -1}" == */ ]]; then echo '<script src="/app.js"></script>'; exit 0; fi
[[ "$CASE" == redirects && "$1" != -*L* && "$site" == *admin* ]] && exit 0
case "$CASE:$site" in
  script-dies-later:*docs*) if ((now < 1100)); then echo "$old"; else echo "$new"; fi ;;
  slow:*|broken-cloudflare-spare:*) if ((now < 1200)); then echo "$old"; else echo "$new"; fi ;;
  old-address-stale:*swimsync.sg|guides-stale:*docs*|broken-cloudflare:*docs*|broken-vercel:*docs*|broken-then-newer:*docs*|wrong-sha:*|down:*) echo "$old" ;;
  superseded*:*) echo "$later" ;;
  moved-on:*admin*) if ((now < 1100)); then echo "$new"; else echo "$later"; fi ;;
  moved-on:*) if ((now < 1100)); then echo "$old"; else echo "$new"; fi ;;
  rolled-back:*admin*) if ((now < 1100)); then echo "$new"; else echo "$old"; fi ;;
  rolled-back:*) if ((now < 1100)); then echo "$old"; else echo "$new"; fi ;;
  unreachable-site:*admin*) exit 22 ;;
  old-page:*) echo '<!doctype html><title>SwimSync</title>' ;;
  no-build-id:*) echo ;;
  *) echo "$new" ;;
esac
STUB
cat > "$S/gh" <<'STUB'
#!/usr/bin/env bash
now=$(cat "$CLOCK")
unreachable() { echo "error connecting to api.github.com" >&2; exit 1; }
if [[ "$1" == run ]]; then
  case "$CASE" in
    ci-down) unreachable ;;
    ci-none) exit 0 ;;
    ci-blip) ((now < 1200)) && unreachable ;;
    ci-pull-request-first) [[ "$*" == *"--branch main"* && "$*" == *"--event push"* ]] || { echo "completed success https://pull-request-checks"; exit 0; } ;;
  esac
  echo "completed success https://ci"; exit 0
fi
[[ "$CASE" == down ]] && unreachable
case "$*" in
  *"/compare/bbbb"*"...main")
    if [[ "$CASE" == superseded-off-main ]]; then echo '{"status":"diverged"}'; else echo '{"status":"identical"}'; fi ;;
  *"/compare/"*"...main")
    case "$CASE" in
      wrong-sha) echo '{"status":"diverged"}' ;;
      broken-then-newer) echo '{"status":"ahead"}' ;;
      *) echo '{"status":"identical"}' ;;
    esac ;;
  *"/compare/"*bbbb) echo '{"status":"ahead"}' ;;
  *"/compare/"*) echo '{"status":"behind"}' ;;
  *"/check-runs"*)
    case "$CASE" in
      broken-cloudflare*|broken-then-newer|broken-other-host) echo '{"check_runs":[{"name":"Workers Builds: swimsync-docs","conclusion":"failure","details_url":"https://build-log","app":{"slug":"cloudflare-workers-and-pages"}}]}' ;;
      *) echo '{"check_runs":[{"name":"backend-tests","conclusion":"failure","details_url":"https://ci","app":{"slug":"github-actions"}}]}' ;;
    esac ;;
  *"/status")
    if [[ "$CASE" == broken-vercel ]]; then echo '{"statuses":[{"context":"Vercel – swimsync-docs","state":"failure","target_url":"https://vercel-log"}]}'
    else echo '{"statuses":[]}'; fi ;;
esac
STUB
chmod +x "$S/date" "$S/sleep" "$S/gh" "$S/curl"
pass=0; fail=0
t() {
  local name="$1" want="$2" say="$3" out rc
  shift 3
  echo 1000 > "$CLOCK"; : > "$CLOCK.sites"
  out="$(CASE="$name" PATH="$S:$PATH" "$ROOT/scripts/watch-deploy.sh" HEAD "$@" 2>"$S/err")"; rc=$?
  if [[ $rc == "$want" && "$out" == *"$say"* ]]; then pass=$((pass + 1))
  else fail=$((fail + 1)); printf 'FAIL %s: want exit %s saying "%s", got exit %s after %ss:\n%s\n' "$name" "$want" "$say" "$rc" "$(($(cat "$CLOCK") - 1000))" "$out"; fi
}
t ok 0 'CI  success'
t ok 0 'DEPLOY  https://docs.swimchapter.com: serves'
t slow 0 '(200s)'
t script-late 0 'WAIT  https://app.swimchapter.com: serves'
t script-late 0 'DEPLOY  https://app.swimchapter.com: serves'
t script-dies-later 0 'WAIT  https://app.swimchapter.com: stopped working since the check above'
t script-never 2 'https://app.swimchapter.com/app.js not loading after 900s'
t script-is-a-page 2 'https://app.swimchapter.com/app.js (cf-ray ray1) not loading after 900s'
t script-empty 2 'https://app.swimchapter.com/app.js (cf-ray ray1) not loading after 900s'
t script-cut-off 2 'https://app.swimchapter.com/app.js (cf-ray ray1) not loading after 900s'
t no-scripts 2 'any script on its page not loading after 900s'
t script-slow 0 'SLOW  https://app.swimchapter.com/app.js took 11s (cf-ray ray1)'
t guides-stale 2 'FAIL  https://docs.swimchapter.com serves aaaaaaa after 900s'
t old-address-stale 2 'FAIL  https://swimsync.sg serves aaaaaaa after 900s'
t unreachable-site 2 'FAIL  https://admin.swimchapter.com serves no build id'
t old-page 2 'FAIL  https://app.swimchapter.com serves no build id'
t no-build-id 2 'serves no build id'
t superseded 0 'superseded by bbbbbbb'
t moved-on 0 'DEPLOY  https://admin.swimchapter.com: superseded by bbbbbbb (100s)'
t redirects 2 'FAIL  https://admin.swimchapter.com serves no build id'
t broken-other-host 0 'CI  success'
t superseded-off-main 2 'serves bbbbbbb after 900s'
t rolled-back 2 'FAIL  https://admin.swimchapter.com serves aaaaaaa after 900s'
t broken-cloudflare 1 'Workers Builds: swimsync-docs: failure — https://build-log'
t broken-vercel 1 'Vercel – swimsync-docs: failure — https://vercel-log'
t broken-then-newer 2 'serves aaaaaaa after 900s'
t wrong-sha 2 'is not on main'
t down 2 'cannot say: GitHub API unreachable for 300s (error connecting to api.github.com)'
t ci-down 2 'cannot say: GitHub API unreachable'
t ci-none 2 'no CI run found'
t ci-blip 0 'CI  success'
t ci-pull-request-first 0 '— https://ci'
t ok 0 'DEPLOY  https://spare-admin.example: serves' --sites https://spare.example/ https://spare-admin.example https://spare-docs.example
if grep -q 'swimchapter\.com\|swimsync\.sg' "$CLOCK.sites"; then fail=$((fail + 1)); echo "FAIL --sites still asked the live addresses"; else pass=$((pass + 1)); fi
t broken-cloudflare-spare 0 'DEPLOY  https://spare-docs.example: serves' --sites https://spare.example https://spare-admin.example https://spare-docs.example
t ok 2 '--sites needs' --sites https://spare.example
echo "watch-deploy: $pass passed, $fail failed"
((fail == 0))
