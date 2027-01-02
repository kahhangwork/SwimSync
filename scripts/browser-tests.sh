#!/usr/bin/env bash
set -uo pipefail
ROOT="$(git rev-parse --show-toplevel)" || exit 2
cd "$ROOT" || exit 2
KEY=swimsync.browserTests
FIND_POLL="${FIND_POLL:-3}"
FIND_TRIES="${FIND_TRIES:-30}"

usage() {
  cat <<'USAGE'
usage: scripts/browser-tests.sh [--on github|mac] [--my-turn] <name> [<name>...]
       scripts/browser-tests.sh --default [github|mac]

Runs 1 to 15 chosen browser tests.
  github  Pushes this branch to the PUBLIC repo and tests the commit there, on up to 5 machines. Uses no local database.
  mac     Tests what your dev servers serve here, uncommitted edits included, and resets the shared local database before each test.
          While other worktrees exist it needs --my-turn: say it only after agreeing a turn with their sessions.
--default shows or sets where a run goes when --on is not given. Every worktree shares it.
An unreleased security fix must use --on mac.

Exit: 0 passed, 1 a test failed, 2 refused and nothing ran, 3 GitHub gave no answer.
On the Mac the runner's own exit code is returned.
USAGE
}
refuse() { echo "✗ $1" >&2; exit 2; }
no_answer() { echo "✗ cannot say: $1" >&2; echo "  To run on the Mac instead, when the local database is free: --on mac" >&2; exit 3; }

on="" my_turn=0 names=()
while (($#)); do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --default)
      (($# <= 2 && ${#names[@]} == 0)) && [[ -z "$on" ]] || refuse "--default only shows or sets the switch: use it on its own"
      case "${2:-}" in
        "") git config --get "$KEY" || echo "github (never set)"; exit 0 ;;
        github|mac) git config --local "$KEY" "$2" || exit 2; echo "browser tests now run on: $2"; exit 0 ;;
        *) refuse "--default takes github or mac" ;;
      esac ;;
    --on) on="${2:-}"; [[ -n "$on" ]] || refuse "--on takes github or mac"; shift 2 ;;
    --my-turn) my_turn=1; shift ;;
    -*) usage >&2; exit 2 ;;
    *) names+=("$1"); shift ;;
  esac
done
if [[ -z "$on" ]]; then
  on="$(git config --get "$KEY")"; rc=$?
  ((rc == 1)) && on=github
  ((rc <= 1)) || refuse "the saved switch could not be read, so nothing was pushed. Say where: --on github or --on mac"
fi
[[ "$on" == github || "$on" == mac ]] || refuse "'$on' is not a place to run: use github or mac"
only="$(node scripts/lib/driver-pick.mjs ${names[@]+"${names[@]}"})" || exit 2

if [[ "$on" == mac ]]; then
  [[ "$ROOT" == */overnight-* ]] || ! grep -q '/overnight-[^/]*$' <<<"$(git worktree list --porcelain | grep '^worktree ')" \
    || refuse "the overnight loop has this Mac until scripts/overnight.sh --morning. Use --on github"
  busy="$(pgrep -f 'run-all-drivers\.sh|phone-tests\.sh|node [^ ]*verify-[a-z0-9-]+\.mjs|supabase test db|deno test|supabase db reset|db-reset\.sh' | tr '\n' ' ')"
  [[ -z "$busy" ]] || refuse "other tests are using the local database (process $busy). Wait for them, or use --on github"
  for url in "${ADMIN_URL:-http://localhost:3000}" "${EXPO_URL:-http://localhost:8081}"; do
    [[ "$url" =~ ^http://(localhost|127\.0\.0\.1):([0-9]+)/?$ ]] || refuse "$url is not a server on this Mac"
    port="${BASH_REMATCH[2]}"
    pid="$(lsof -nP -tiTCP:"$port" -sTCP:LISTEN | head -1)"
    [[ -n "$pid" ]] || refuse "nothing listens on :$port. Start both dev servers from this checkout first"
    cwd="$(lsof -a -p "$pid" -d cwd -Fn | sed -n 's/^n//p')"
    [[ "$cwd" == "$ROOT"/* && "$cwd" != "$ROOT"/.claude/worktrees/* ]] || refuse "the server on :$port runs from $cwd, not from this checkout, so it would test other code"
  done
  lock="$(cd "$(git rev-parse --git-common-dir)" && pwd)/swimsync-browser-tests.lock"
  if command -v lockf >/dev/null; then hold=(lockf -k -s -t 0 "$lock"); else hold=(flock -n -E 75 "$lock"); fi
  others=$(($(git worktree list --porcelain | grep -c '^worktree ') - 1))
  ((others == 0 || my_turn)) || refuse "$others other worktree(s) share the database this resets. Agree a turn with their sessions, then add --my-turn"
  echo "Running on this Mac: $only"
  [[ -z "$(git status --porcelain)" ]] || echo "⚠ uncommitted changes are included, so a pass proves nothing about the commit"
  "${hold[@]}" .claude/skills/run-ui-playwright/drivers/run-all-drivers.sh --only "$only"
  rc=$?
  ((rc == 75)) && refuse "another browser run holds the local database. Wait for it, or use --on github"
  exit "$rc"
fi

[[ "${SWIMSYNC_UNATTENDED:-}" != 1 ]] || refuse "overnight work never pushes"
branch="$(git symbolic-ref --quiet --short HEAD)" || refuse "no branch is checked out, so there is nothing to push"
[[ "$branch" != main ]] || refuse "main is pushed only by /deploy"
[[ "$branch" != prototype/* ]] || refuse "a prototype/ branch stays on this Mac"
dirty="$(git status --porcelain)" || refuse "git status failed, so uncommitted changes cannot be ruled out"
[[ -z "$dirty" ]] || refuse "uncommitted changes: GitHub tests only what is committed"
sha="$(git rev-parse HEAD)"

echo "Running on GitHub: $only"
new="$(git log --format='  %h %s' HEAD --not --remotes=origin)" || refuse "the commits this push would publish could not be listed"
[[ -z "$new" ]] || printf '%s commit(s) become public:\n%s\n' "$(wc -l <<<"$new" | tr -d ' ')" "$new"
echo "Pushing $branch (${sha:0:8}) to the public repo"
git push origin "HEAD:refs/heads/$branch" || no_answer "the push of $branch did not go through, so nothing ran"
tag="$(date +%s)-$$-$RANDOM"
gh workflow run ui-drivers.yml --ref "$branch" -f only="$only" -f tag="$tag" \
  || no_answer "GitHub did not start the run. If it says an input is unexpected, merge main into $branch first"

run=""
for ((i = 0; i < FIND_TRIES; i++)); do
  run="$(gh run list --workflow ui-drivers.yml --branch "$branch" --event workflow_dispatch --limit 20 \
    --json databaseId,displayTitle,headSha \
    | jq -r --arg t "[$tag]" --arg s "$sha" 'map(select((.displayTitle | contains($t)) and .headSha == $s)) | .[0].databaseId // empty')" || run=""
  [[ -n "$run" ]] && break
  sleep "$FIND_POLL"
done
[[ -n "$run" ]] || no_answer "the run was started but cannot be found for ${sha:0:8}. Look for [$tag] on the Actions page"
echo "Run: https://github.com/kahhangwork/SwimChapter/actions/runs/$run"

WATCH_POLL="${WATCH_POLL:-20}" scripts/watch-run.sh "$run" --deadline 60 || no_answer "the run did not finish while this was watching"
verdict="$(gh run view "$run" --json conclusion -q .conclusion)" || no_answer "the run finished, but its result could not be read"
out="$(mktemp -d)"
got=0
if gh run download "$run" -n ui-driver-run -D "$out" && [[ -f "$out/summary.md" ]]; then
  got=1
  cat "$out/summary.md"
  echo "Logs and pictures: $out"
fi
[[ "$verdict" == success ]] || { echo "✗ GitHub run: ${verdict:-no result}"; exit 1; }
((got)) || no_answer "GitHub says the run passed, but its results could not be downloaded"
echo "✓ passed on GitHub: $only"
