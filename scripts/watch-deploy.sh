#!/usr/bin/env bash

set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

POLL=20
VERCEL_GRACE=120
VERCEL_DEADLINE=900
CI_GRACE=180
CI_DEADLINE=2400
GITHUB_OUTAGE=300
CONTEXTS=("Vercel – swimsync-app" "Vercel – swimsync-admin")

(($# >= 1)) || { echo "usage: $0 <sha> [--expect <url> <string>]... [--no-ci]" >&2; exit 2; }
SHA="$(git rev-parse --verify --quiet "$1^{commit}")" || { echo "FAIL  not a commit: $1"; exit 2; }
shift
EXPECT=(); WATCH_CI=1
while (($#)); do
  case "$1" in
    --expect) (($# >= 3)) || { echo "FAIL  --expect needs <url> <string>"; exit 2; }
              EXPECT+=("$2" "$3"); shift 3 ;;
    --no-ci)  WATCH_CI=0; shift ;;
    *)        echo "FAIL  unknown argument: $1"; exit 2 ;;
  esac
done
for ((i = 0; i < ${#EXPECT[@]}; i += 2)); do
  want="${EXPECT[i+1]}"
  if [[ "$want" != *[[:space:]]* && "$want" =~ ^[a-z]+[A-Z0-9_][A-Za-z0-9_]*$ ]]; then
    echo "FAIL  --expect '$want' is an identifier — a minified bundle renames it. Grep a contiguous user-visible string (§7.51)"; exit 2
  fi
  if git grep -qF -- "$want" "$SHA^" -- SwimSyncApp SwimSyncAdmin 2>/dev/null; then
    echo "FAIL  --expect '$want' is already in $(git rev-parse --short "$SHA^") — Vercel builds every commit of a push, so it proves nothing about $(git rev-parse --short "$SHA"). Pick a string only the LAST commit adds (§7.271)"; exit 2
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

production() {
  local id
  prod=""; prod_url=""
  ask_github gh api "repos/{owner}/{repo}/deployments?sha=$1&per_page=100" || return 1
  id="$(jq -r --arg e "Production – ${2#Vercel – }" 'map(select(.environment==$e)) | max_by(.id) | .id // empty' <<<"$answer")"
  [[ -n "$id" ]] || return 0
  ask_github gh api "repos/{owner}/{repo}/deployments/$id/statuses" || return 1
  prod="$(jq -r 'if .[0].state == "inactive" and any(.[]; .state == "success") then "success" else .[0].state // empty end' <<<"$answer")"
  prod_url="$(jq -r '.[0] | .log_url // .target_url // empty' <<<"$answer")"
}

newer_build() {
  local ctx="$1" shas sha state waiting=0
  verdict=waiting
  ask_github gh api "repos/{owner}/{repo}/compare/$SHA...main" || return 0
  shas="$(jq -r 'select(.status=="ahead") | .commits | reverse | .[].sha' <<<"$answer")"
  for sha in $shas; do
    ask_github gh api "repos/{owner}/{repo}/commits/$sha/status" || return 0
    state="$(jq -r --arg c "$ctx" '.statuses[]? | select(.context==$c) | .state' <<<"$answer" | head -1)"
    production "$sha" "$ctx" || return 0
    [[ "$prod" == success ]] && { verdict="${sha:0:7}"; return 0; }
    case "${prod:-$state}" in
      failure|error) ;;
      *)             waiting=1 ;;
    esac
  done
  ((waiting)) || verdict=none
}

done_ctx="|"
ndone=0
polls=0
while :; do
  ask_github gh api "repos/{owner}/{repo}/commits/$SHA/status" || { sleep "$POLL"; continue; }
  json="$answer"
  polls=$((polls + 1))
  seen=0
  for ctx in "${CONTEXTS[@]}"; do
    state="$(jq -r --arg c "$ctx" '.statuses[]? | select(.context==$c) | .state' <<<"$json" | head -1)"
    [[ -n "$state" ]] && seen=$((seen + 1))
    [[ "$done_ctx" == *"|$ctx|"* ]] && continue
    production "$SHA" "$ctx" || continue
    [[ -z "$state" && -n "$prod" ]] && seen=$((seen + 1))
    note=""
    case "$prod" in
      success)       echo "DEPLOY  $ctx: success on $short ($(elapsed)s)"; done_ctx="$done_ctx$ctx|"; ndone=$((ndone + 1)); continue ;;
      failure|error) state="$prod" ;;
      ?*)            continue ;;
      *)             ((polls * POLL > VERCEL_GRACE)) || continue
                     note=" (GitHub has no finished Production deployment, so this may be the preview build)" ;;
    esac
    case "$state" in
      failure|error)
        link="${prod_url:-$(jq -r --arg c "$ctx" '.statuses[]|select(.context==$c)|.target_url' <<<"$json" | head -1)}"
        if [[ -z "$prod" ]] && jq -e --arg c "$ctx" '.statuses[] | select(.context==$c) | (.description // "") | test("cancell?ed"; "i")' <<<"$json" >/dev/null; then
          newer_build "$ctx"
          case "$verdict" in
            waiting) continue ;;
            none)    state="cancelled, and no newer commit on main has deployed" ;;
            *)       echo "DEPLOY  $ctx: cancelled on $short, superseded by $verdict ($(elapsed)s)"; done_ctx="$done_ctx$ctx|"; ndone=$((ndone + 1)); continue ;;
          esac
        fi
        echo "FAIL  $ctx: $state on $short$note — $link"; exit 1 ;;
    esac
  done
  ((ndone == ${#CONTEXTS[@]})) && break
  if ((seen == 0 && polls * POLL > VERCEL_GRACE)); then
    echo "FAIL  no Vercel status for $short after ${VERCEL_GRACE}s — wrong sha, or the push did not reach main"; exit 2
  fi
  (($(elapsed) > VERCEL_DEADLINE)) && { echo "FAIL  Vercel still not done after ${VERCEL_DEADLINE}s — no successful Production deployment seen for$(for ctx in "${CONTEXTS[@]}"; do [[ "$done_ctx" == *"|$ctx|"* ]] || printf ' %s' "${ctx#Vercel – }"; done)"; exit 2; }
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
