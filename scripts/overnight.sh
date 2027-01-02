#!/usr/bin/env bash
set -euo pipefail
[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "✗ TZ=Asia/Singapore is not +0800 here — install tzdata" >&2; exit 2; }

usage() {
  cat <<'EOF'
usage: scripts/overnight.sh <queue-file>   start the overnight loop on 1-3 BACKLOG items, one per line
       scripts/overnight.sh --preflight    run every start check and credential probe, start nothing
       scripts/overnight.sh --morning      check every overnight/* branch with main's copy of the scope check
       scripts/overnight.sh --deadline     print seconds until the 07:00 SGT hard stop
       scripts/overnight.sh --queue <file> print the queue's items, or refuse it
Run it from the root checkout, on the user's word only (WORKFLOW_IMPROVEMENT_PLAN Unit 4).
exit: 0 done · 1 a check refused a branch (--morning) · 2 refused to start
EOF
}
refuse() { echo "✗ overnight: $1" >&2; exit 2; }
say() { printf '%s %s\n' "$(TZ=Asia/Singapore date '+%F %H:%M')" "$1" | tee -a "${LOG:-/dev/null}"; }

secs_to_stop() {
  local now="${OVERNIGHT_NOW:-$(date +%s)}" d
  d=$(( (25200 - (now + 28800) % 86400 + 86400) % 86400 ))
  (( d > 0 )) || d=86400
  echo "$d"
}

queue_items() {
  [[ -f "$1" ]] || refuse "no queue file: $1"
  local items n
  items="$(grep -vE '^[[:space:]]*$' "$1" || true)"
  n="$(printf '%s' "$items" | grep -c . || true)"
  (( n >= 1 && n <= 3 )) || refuse "the queue holds $n item(s); it takes 1 to 3, one per line"
  printf '%s\n' "$items"
}

morning() {
  local root t branches b rc=0 paths
  root="$(git rev-parse --show-toplevel)"
  git -C "$root" fetch -q origin main
  t="$(mktemp -d)"
  mkdir -p "$t/scripts/lib" "$t/features"
  git -C "$root" show origin/main:scripts/check-unattended-scope.sh >"$t/scripts/check-unattended-scope.sh"
  git -C "$root" show origin/main:scripts/lib/billing-paths.txt >"$t/scripts/lib/billing-paths.txt"
  git -C "$root" show origin/main:features/INDEX.tsv >"$t/features/INDEX.tsv"
  branches="$(git -C "$root" for-each-ref --format='%(refname:short)' refs/heads/overnight/)"
  [[ -n "$branches" ]] || echo "✓ overnight: no overnight/* branch to check"
  while IFS= read -r b; do
    [[ -n "$b" ]] || continue
    paths="$(git -C "$root" diff --name-status --no-renames -z "origin/main...$b" | perl -0 -ne 'chomp; if (defined $s) { print "$s\t$_\n"; undef $s } else { $s = substr($_, 0, 1) }')"
    echo "── $b ($(git -C "$root" rev-list --count "origin/main..$b") commit(s))"
    printf '%s\n' "$paths" | bash "$t/scripts/check-unattended-scope.sh" --paths || rc=1
  done <<<"$branches"
  local wt dirty
  for wt in $(git -C "$root" worktree list --porcelain | sed -n 's/^worktree //p' | grep '/\.claude/worktrees/overnight-' || true); do
    dirty="$(git -C "$wt" status --porcelain --untracked-files=all)"
    if [[ -n "$dirty" ]]; then
      echo "── uncommitted work left in $wt:"
      git -C "$wt" add -A
      git -C "$wt" diff --cached --name-status --no-renames -z | perl -0 -ne 'chomp; if (defined $s) { print "$s\t$_\n"; undef $s } else { $s = substr($_, 0, 1) }' \
        | bash "$t/scripts/check-unattended-scope.sh" --paths || true
      git -C "$wt" reset -q
      echo "  kept: read it, then git worktree remove --force $wt"
      rc=1
    else
      git -C "$root" worktree remove "$wt" && echo "── removed the clean worktree $wt"
    fi
  done
  rm -rf "$t"
  return "$rc"
}

blank_credentials() {
  export SWIMSYNC_UNATTENDED=1
  export SUPABASE_ACCESS_TOKEN=refused GH_TOKEN=refused GITHUB_TOKEN=refused VERCEL_TOKEN=refused
  export GIT_SSH_COMMAND=false GIT_TERMINAL_PROMPT=0 GIT_ASKPASS=false SSH_ASKPASS=false
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=credential.helper GIT_CONFIG_VALUE_0=
  unset RESEND_API_KEY SUPABASE_DB_PASSWORD SUPABASE_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY \
    EXPO_PUBLIC_SUPABASE_URL EXPO_PUBLIC_SUPABASE_ANON_KEY ADMIN_URL EXPO_URL 2>/dev/null || true
}

env_url_local() {
  local v
  v="$(grep -E "^[[:space:]]*(export[[:space:]]+)?$2[[:space:]]*=" "$1" 2>/dev/null | tail -1 | sed -E 's/^[^=]*=[[:space:]]*//; s/[[:space:]]+$//; s/^["\x27]//; s/["\x27]$//')"
  [[ "$v" =~ ^http://(127\.0\.0\.1|localhost):54321/?$ ]]
}

reachable() {
  local code
  code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$1" || true)"
  [[ -n "$code" && "$code" != 000 ]] || refuse "cannot reach $1, so a refused probe would prove nothing — check the network"
}

must_fail() {
  local name="$1" auth="$2" rc=0 out; shift 2
  out="$(perl -e 'alarm 60; exec @ARGV or exit 127' "$@" 2>&1)" || rc=$?
  case "$rc" in
    0) refuse "credential probe SUCCEEDED, so the loop could reach it: $name" ;;
    127) echo "  ✓ not installed: $name"; return 0 ;;
    142) refuse "credential probe timed out, which proves nothing: $name" ;;
  esac
  grep -Eq -- "$auth" <<<"$out" || refuse "credential probe failed, but not with an auth refusal, which proves nothing: $name — $(tail -1 <<<"$out")"
  echo "  ✓ refused: $name"
}

preflight() {
  local root="$1" n port
  [[ "$(git -C "$root" rev-parse --show-toplevel)" == "$root" ]] || refuse "run it from the root checkout"
  [[ "$(git -C "$root" rev-parse --absolute-git-dir)" == "$(cd "$root" && cd "$(git rev-parse --git-common-dir)" && pwd)" ]] \
    || refuse "run it from the root checkout, not a worktree"
  n="$(git -C "$root" worktree list --porcelain | grep -c '^worktree ' || true)"
  [[ "$n" == 1 ]] || refuse "another worktree exists, and the loop resets the database it shares"
  [[ -z "$(git -C "$root" status --porcelain)" ]] || refuse "the root checkout has uncommitted changes"
  for port in 3000 8081; do
    [[ -z "$(lsof -nP -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true)" ]] || refuse "something already listens on :$port — stop the day's dev servers"
  done
  [[ "$(git -C "$root" config core.hooksPath || true)" == .githooks ]] || refuse "the pre-commit hook is off — git config core.hooksPath .githooks"
  (cd "$root" && supabase status >/dev/null 2>&1) || refuse "the local Supabase stack is not running — supabase start"
  (( $(secs_to_stop) >= 3600 )) || refuse "less than an hour before the 07:00 SGT hard stop"
  blank_credentials
  reachable https://api.github.com
  reachable https://api.supabase.com
  reachable https://api.vercel.com
  echo "credential probes (each must FAIL):"
  must_fail "supabase projects list" 'InvalidAccessToken|Unauthorized|HTTP 401' supabase projects list
  must_fail "gh api user" 'Bad credentials|HTTP 401' gh api user
  must_fail "git push --dry-run" 'could not read Username|Authentication failed|terminal prompts disabled' \
    git -C "$root" push --dry-run origin HEAD:refs/heads/overnight-probe
  must_fail "scripts/prod-query-ro.sh" 'InvalidAccessToken|Unauthorized|HTTP 401' "$root/scripts/prod-query-ro.sh" "select 1"
  must_fail "vercel whoami" 'token|credentials|401|not logged|Not authorized' vercel whoami
  (cd "$root" && supabase status >/dev/null 2>&1) || refuse "the local stack stopped answering once credentials were blanked"
}

wait_200() {
  local i code
  for i in $(seq 1 120); do
    code="$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "$1" || true)"
    case "$code" in 2*|3*) return 0 ;; esac
    sleep 5
  done
  return 1
}

edge_serving() {
  local i body probe="http://127.0.0.1:54321/functions/v1/public-package?token=00000000000000000000000000000000"
  for i in $(seq 1 36); do
    body="$(curl -s --max-time 30 -w ' HTTP%{http_code}' "$probe" || true)"
    case "$body" in *not_found*HTTP404) return 0 ;; esac
    sleep 5
  done
  return 1
}

stop_servers() {
  local pid port cwd
  for pid in ${PIDS[@]+"${PIDS[@]}"}; do kill "$pid" 2>/dev/null || true; done
  for port in 3000 8081; do
    for pid in $(lsof -nP -tiTCP:"$port" -sTCP:LISTEN 2>/dev/null || true); do
      cwd="$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p')"
      [[ "$cwd" == "$WT"* ]] && kill "$pid" 2>/dev/null || true
    done
  done
}

case "${1:-}" in
  -h|--help|"") usage; [[ -n "${1:-}" ]] && exit 0 || exit 2 ;;
  --deadline) secs_to_stop; exit 0 ;;
  --queue) queue_items "${2:-}"; exit 0 ;;
  --env-ok) env_url_local "${2:-}" "${3:-}"; exit $? ;;
  --morning) morning; exit $? ;;
esac

ROOT="$(git rev-parse --show-toplevel)"
if [[ "$1" == --preflight ]]; then
  preflight "$ROOT"
  echo "✓ overnight preflight: every start check passed and every credential probe was refused; nothing started"
  exit 0
fi

ITEMS="$(queue_items "$1")"
git -C "$ROOT" fetch -q origin main
preflight "$ROOT"
STOP_AT=$(( $(date +%s) + $(secs_to_stop) ))

STAMP="$(TZ=Asia/Singapore date +%Y%m%d-%H%M)"
COMMON="$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd)"
LOGDIR="$COMMON/swimsync-overnight/$STAMP"
mkdir -p "$LOGDIR"
LOG="$LOGDIR/log.md"
export OVERNIGHT_LOG="$LOG"
printf '%s\n' "$ITEMS" >"$LOGDIR/queue.txt"
WT="$ROOT/.claude/worktrees/overnight-$STAMP"
PIDS=()
WATCH=""
CLAUDE=""
STARTED=""
trap '[[ -n "$STARTED" ]] || git -C "$ROOT" worktree remove --force "$WT" 2>/dev/null || true; stop_servers; [[ -z "$WATCH" ]] || kill "$WATCH" 2>/dev/null || true; [[ -z "$CLAUDE" ]] || kill -KILL -- "-$CLAUDE" 2>/dev/null || true; say "loop ended"' EXIT
trap 'exit 143' TERM INT
LAUNCHER=$$
(
  while (( $(date +%s) < STOP_AT )); do sleep 30; done
  echo "$(TZ=Asia/Singapore date '+%F %H:%M') HARD STOP 07:00 SGT" >>"$LOG"
  c="$(cat "$LOGDIR/claude.pid" 2>/dev/null || true)"
  [[ -z "$c" ]] || { kill -TERM -- "-$c" 2>/dev/null || true; sleep 30; }
  kill -TERM "$LAUNCHER" 2>/dev/null || true
) &
WATCH=$!

say "overnight $STAMP: $(printf '%s\n' "$ITEMS" | grep -c .) item(s), hard stop in $(( $(secs_to_stop) / 60 )) min"
git -C "$ROOT" worktree add -q "$WT" -b "overnight/$STAMP-base" origin/main
for f in SwimChapterAdmin/.env.local SwimChapterApp/.env supabase/functions/.env; do
  grep -vE '^[[:space:]]*(export[[:space:]]+)?RESEND[A-Z_]*[[:space:]]*=' "$ROOT/$f" >"$WT/$f" || true
done
env_url_local "$WT/SwimChapterApp/.env" EXPO_PUBLIC_SUPABASE_URL || refuse "SwimChapterApp/.env's EXPO_PUBLIC_SUPABASE_URL is not the local stack"
env_url_local "$WT/SwimChapterAdmin/.env.local" NEXT_PUBLIC_SUPABASE_URL || refuse "SwimChapterAdmin/.env.local's NEXT_PUBLIC_SUPABASE_URL is not the local stack"

say "installing dependencies"
inst=()
(cd "$WT/SwimChapterAdmin" && npm ci --no-audit --no-fund >"$LOGDIR/npm-admin.log" 2>&1) & inst+=($!)
(cd "$WT/SwimChapterApp" && npm ci --no-audit --no-fund >"$LOGDIR/npm-app.log" 2>&1) & inst+=($!)
(cd "$WT/.claude/skills/run-ui-playwright/drivers" && npm ci --no-audit --no-fund >"$LOGDIR/npm-drivers.log" 2>&1) & inst+=($!)
(npm ci --prefix "$WT/tools/eslint" --no-audit --no-fund >"$LOGDIR/npm-eslint.log" 2>&1) & inst+=($!)
for p in "${inst[@]}"; do wait "$p" || refuse "an npm ci failed — read $LOGDIR/npm-*.log"; done

say "starting dev servers and edge functions"
(cd "$WT/SwimChapterAdmin" && exec npm run dev >"$LOGDIR/admin.log" 2>&1) & PIDS+=($!)
(cd "$WT/SwimChapterApp" && exec npx expo start --web </dev/null >"$LOGDIR/expo.log" 2>&1) & PIDS+=($!)
(cd "$WT" && exec supabase functions serve --env-file supabase/functions/.env --no-verify-jwt >"$LOGDIR/functions.log" 2>&1) & PIDS+=($!)
wait_200 http://localhost:3000 || refuse "the admin dev server never came up — $LOGDIR/admin.log"
wait_200 http://localhost:8081 || refuse "Expo never came up — $LOGDIR/expo.log"
bundle="$(curl -s http://localhost:8081 | grep -o 'src="[^"]*bundle[^"]*"' | head -1 | sed 's/^src="//;s/"$//' || true)"
[[ -z "$bundle" ]] || curl -s -o /dev/null --max-time 600 "http://localhost:8081$bundle" || true
edge_serving || refuse "the edge runtime never served — $LOGDIR/functions.log"

PROMPT="$(cat "$WT/scripts/lib/overnight-prompt.md")

Queue, in order:
$ITEMS

The decision log is \$OVERNIGHT_LOG ($LOG). The hard stop is 07:00 SGT."

(( $(date +%s) < STOP_AT - 600 )) || refuse "setup ran to within 10 minutes of the 07:00 SGT hard stop"
STARTED=1
say "claude started"
(cd "$WT" && exec perl -e 'setpgrp(0, 0); exec @ARGV or exit 127' claude -p "$PROMPT" --permission-mode dontAsk \
  --allowedTools Bash Read Edit Write Glob Grep TodoWrite \
  --output-format stream-json --verbose >"$LOGDIR/claude.jsonl" 2>"$LOGDIR/claude.err") &
CLAUDE=$!
echo "$CLAUDE" >"$LOGDIR/claude.pid"
rc=0
wait "$CLAUDE" || rc=$?
say "claude exited ($rc). Morning: scripts/overnight.sh --morning, then read $LOG"
exit "$rc"
