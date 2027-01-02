#!/usr/bin/env bash

set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

POLL=20
SITE_DEADLINE=900
CI_GRACE=180
CI_DEADLINE=2400
GITHUB_OUTAGE=300
SITES=(https://app.swimchapter.com https://admin.swimchapter.com https://docs.swimchapter.com https://swimsync.sg https://admin.swimsync.sg https://docs.swimsync.sg)

(($# >= 1)) || { echo "usage: $0 <sha> [--expect <url> <string>]... [--sites <app> <admin> <guides>] [--no-ci]" >&2; exit 2; }
SHA="$(git rev-parse --verify --quiet "$1^{commit}")" || { echo "FAIL  not a commit: $1"; exit 2; }
shift
EXPECT=(); WATCH_CI=1; SPARE=0
while (($#)); do
  case "$1" in
    --expect) (($# >= 3)) || { echo "FAIL  --expect needs <url> <string>"; exit 2; }
              EXPECT+=("$2" "$3"); shift 3 ;;
    --sites)  (($# >= 4)) || { echo "FAIL  --sites needs <app> <admin> <guides>"; exit 2; }
              SITES=("${2%/}" "${3%/}" "${4%/}"); SPARE=1; shift 4 ;;
    --no-ci)  WATCH_CI=0; shift ;;
    *)        echo "FAIL  unknown argument: $1"; exit 2 ;;
  esac
done
for ((i = 0; i < ${#EXPECT[@]}; i += 2)); do
  want="${EXPECT[i+1]}"
  if [[ "$want" != *[[:space:]]* && "$want" =~ ^[a-z]+[A-Z0-9_][A-Za-z0-9_]*$ ]]; then
    echo "FAIL  --expect '$want' is an identifier — a minified bundle renames it. Grep a contiguous user-visible string (§7.51)"; exit 2
  fi
  if git grep -qF -- "$want" "$SHA^" -- Swim{Chapter,Sync}{App,Admin} 2>/dev/null; then
    echo "FAIL  --expect '$want' is already in $(git rev-parse --short "$SHA^") — the host can build every commit of a push, so it proves nothing about $(git rev-parse --short "$SHA"). Pick a string only the LAST commit adds (§7.271)"; exit 2
  fi
done
short="${SHA:0:7}"
start=$(date +%s)
elapsed() { echo $(( $(date +%s) - start )); }

gh_err="$(mktemp)"
trap 'rm -f "$gh_err"' EXIT
answer=""; answered=0; silent_since=""
ask_github() {
  local heard=1
  if ! answer="$("$@" 2>"$gh_err")"; then
    answer=""
    grep -Eq 'HTTP (404|422)' "$gh_err" || heard=0
  fi
  if ((heard)); then answered=$((answered + 1)); silent_since=""; return 0; fi
  local now; now=$(date +%s)
  silent_since="${silent_since:-$now}"
  if ((now - silent_since >= GITHUB_OUTAGE)); then
    echo "FAIL  cannot say: GitHub API unreachable for $((now - silent_since))s ($(head -1 "$gh_err")) — no verdict on $short. Do not push again or revert; re-run this when GitHub answers"
    exit 2
  fi
  return 1
}

build_failures() {
  local found
  ask_github gh api "repos/{owner}/{repo}/commits/$SHA/check-runs?per_page=100" || return 1
  found="$(jq -r '.check_runs[]? | select(.app.slug == "cloudflare-workers-and-pages" and (.conclusion // "" | IN("failure", "timed_out", "cancelled")))
    | "\(.name): \(.conclusion) — \(.details_url)"' <<<"$answer")"
  ask_github gh api "repos/{owner}/{repo}/commits/$SHA/status" || return 1
  failures="$found${found:+; }$(jq -r '.statuses[]? | select((.context | startswith("Vercel")) and (.state | IN("failure", "error")))
    | "\(.context): \(.state) — \(.target_url)"' <<<"$answer")"
}

on_main() {
  ask_github gh api "repos/{owner}/{repo}/compare/$1...main" || return 2
  main_is="$(jq -r '.status // empty' <<<"$answer")"
  [[ "$main_is" == identical || "$main_is" == ahead ]]
}

replaces() {
  ask_github gh api "repos/{owner}/{repo}/compare/$SHA...$1" && [[ "$(jq -r .status <<<"$answer")" == ahead ]] && on_main "$1"
}

exec 3>&1
broken_script() {
  local html src got ok kind took size ray any=""
  html="$(curl -fsSL --max-time 20 "$1/" 2>/dev/null)" || { echo "its page"; return; }
  for src in $(grep -oE 'src="[^"]+\.js[^"]*"' <<<"$html" | sed -E 's/^src="//; s/"$//' | sort -u); do
    [[ "$src" == http* ]] || src="$1$src"
    ok=1
    got="$(curl -fsSL --max-time 50 -o /dev/null -w '%{time_total}|%{size_download}|%header{cf-ray}|%{content_type}' "$src" 2>/dev/null)" || ok=0
    IFS='|' read -r took size ray kind <<<"$got"
    [[ $ok == 1 && "$kind" == *javascript* && "${size:-0}" -gt 0 ]] || { echo "$src${ray:+ (cf-ray $ray)}"; return; }
    any=1
    ((${took%%.*} < 5)) || echo "SLOW  $src took ${took%%.*}s${ray:+ (cf-ray $ray)}" >&3
  done
  [[ -n "$any" ]] || echo "any script on its page"
}

told=()
served=()
while :; do
  good=()
  main_ok=0; is_tip=0
  if on_main "$SHA"; then
    main_ok=1
    [[ "$main_is" == identical ]] && is_tip=1
  elif (($? == 1)); then
    echo "FAIL  $short is not on main — wrong sha, or the push did not reach main"; exit 2
  fi
  for i in "${!SITES[@]}"; do
    site="${SITES[i]}"
    build="$(curl -fsS --max-time 10 "$site/build.txt?$SHA" 2>/dev/null | head -c 41)" || build=""
    [[ "$build" =~ ^[0-9a-f]{40}$ ]] || build=""
    served[i]="${build:0:7}"
    if [[ "$build" == "$SHA" ]]; then say="serves $short"
    elif [[ -n "$build" ]] && replaces "$build"; then say="superseded by ${build:0:7}"
    else continue
    fi
    if [[ "${told[i]:-}" != "$say" ]]; then
      broken="$(broken_script "$site")"
      if [[ -n "$broken" ]]; then
        [[ "${told[i]:-}" == "broken $say" ]] || echo "WAIT  $site: $say, but visitors may see a blank page: $broken does not load ($(elapsed)s)"
        told[i]="broken $say"
        served[i]="$say with $broken not loading"
        continue
      fi
      echo "DEPLOY  $site: $say ($(elapsed)s)"
      told[i]="$say"
    fi
    good+=("$site")
  done
  if ((main_ok && ${#good[@]} == ${#SITES[@]})); then
    for i in "${!SITES[@]}"; do
      broken="$(broken_script "${SITES[i]}")"
      [[ -n "$broken" ]] || continue
      echo "WAIT  ${SITES[i]}: stopped working since the check above: $broken does not load ($(elapsed)s)"
      served[i]="${told[i]} with $broken not loading"
      told[i]="stopped"
      good=()
    done
    ((${#good[@]})) && break
  fi
  if ((is_tip && !SPARE)); then
    failures=""
    build_failures && [[ -n "$failures" ]] && { echo "FAIL  build of $short: $failures"; exit 1; }
  fi
  if (($(elapsed) > SITE_DEADLINE)); then
    for i in "${!SITES[@]}"; do
      [[ " ${good[*]-} " == *" ${SITES[i]} "* ]] || echo "FAIL  ${SITES[i]} serves ${served[i]:-no build id} after ${SITE_DEADLINE}s, not $short"
    done
    exit 2
  fi
  sleep "$POLL"
done

for ((i = 0; i < ${#EXPECT[@]}; i += 2)); do
  url="${EXPECT[i]}"; want="${EXPECT[i+1]}"
  origin="$(sed -E 's#^(https?://[^/]+).*#\1#' <<<"$url")"
  found=0
  for attempt in 1 2 3; do
    html="$(curl -fsSL "$url" 2>/dev/null)" || html=""
    if grep -qF -- "$want" <<<"$html"; then found=1; break; fi
    for src in $(grep -oE 'src="[^"]+\.js[^"]*"' <<<"$html" | sed -E 's/^src="//; s/"$//' | sort -u); do
      [[ "$src" == http* ]] || src="$origin$src"
      js="$(curl -fsSL "$src" 2>/dev/null)" || js=""
      if grep -qF -- "$want" <<<"$js"; then found=1; break 2; fi
    done
    sleep "$POLL"
  done
  if ((found)); then echo "LIVE  $url serves \"$want\""
  elif [[ "$(curl -sL -o /dev/null -w '%{http_code}' "$url")" == 404 ]]; then
    echo "FAIL  $url is a 404 — no such page, so this says nothing about the build. Point --expect at a route that exists"; exit 1
  elif [[ "$url" =~ ^https?://[^/]+/?$ ]]; then
    echo "FAIL  $url does not serve \"$want\" — INCONCLUSIVE: this greps only the scripts the ROOT page loads, and Next.js/Expo split per route. Point --expect at the route that renders the string (§7.398, §7.72)"; exit 1
  else echo "FAIL  $url does not serve \"$want\" — the live build is not this change"; exit 1; fi
done
((${#EXPECT[@]} > 0)) || echo "DEPLOY  no --expect given — the bundle was NOT checked (§7.31)"

((WATCH_CI)) || exit 0

answered=0
while :; do
  ask_github gh run list --commit "$SHA" --workflow CI --branch main --event push --limit 1 --json status,conclusion,url \
        --jq '.[0] // empty | "\(.status) \(if (.conclusion // "") == "" then "-" else .conclusion end) \(.url)"' \
    || { sleep "$POLL"; continue; }
  run="$answer"
  if [[ -z "$run" ]]; then
    ((answered * POLL > CI_GRACE)) && { echo "FAIL  no CI run found for $short after ${CI_GRACE}s — the query matched nothing"; exit 2; }
  else
    read -r status conclusion url <<<"$run"
    if [[ "$status" == completed ]]; then
      if [[ "$conclusion" == success ]]; then echo "CI  success on $short — $url"; exit 0
      else echo "FAIL  CI $conclusion on $short — $url"; exit 1; fi
    fi
  fi
  (($(elapsed) > CI_DEADLINE)) && { echo "FAIL  CI still running after ${CI_DEADLINE}s — $url"; exit 2; }
  sleep "$POLL"
done
