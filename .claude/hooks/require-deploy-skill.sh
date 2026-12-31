#!/usr/bin/env bash
set -euo pipefail

TTL_SECS=7200

marker_path() { printf '%s/swimsync-deploy-ok' "$(git rev-parse --absolute-git-dir)"; }
comparison="$(cd "$(dirname "$0")/../.." && pwd)/scripts/compare-billing.sh"

if [[ "${1:-}" == "mark" ]]; then
  if (( $# > 2 )) || [[ "${2:-HEAD}" == -* ]]; then
    echo "usage: require-deploy-skill.sh mark [<sha>]" >&2
    exit 1
  fi
  sha="$(git rev-parse --verify "${2:-HEAD}^{commit}")"
  rm -f "$(marker_path)"
  base="$(git rev-parse --verify refs/remotes/origin/main)"
  "$comparison" --gate "$sha"
  printf '%s %s %s\n' "$sha" "$(date +%s)" "$base" >"$(marker_path)"
  echo "✓ /deploy gate marked for ${sha:0:8} — push to main / functions deploy / db push --remote allowed for 2 h"
  exit 0
fi
if [[ "${1:-}" == "clear" ]]; then
  rm -f "$(marker_path)"; echo "✓ /deploy gate cleared"; exit 0
fi

cmd="$(jq -r '.tool_input.command // empty')"
[[ -z "$cmd" ]] && exit 0

stripped="$(printf '%s' "$cmd" | perl -0777 -pe '
  s/<<-?\s*([\x27"]?)(\w+)\1[^\n]*\n.*?\n\s*\2[ \t]*(?=\n|\z)//gs;  # heredoc bodies
  s/([\x27"])([\w.\/:+@-]+)\1/$2/g;                                    # a quoted bare word, such as a ref
  s/\x27[^\x27]*\x27//g;                                              # single-quoted text
  s/"(?:[^"\\]|\\.)*"//g;                                             # double-quoted text
')"

segs=()
while IFS= read -r line || [[ -n "$line" ]]; do segs+=("$line"); done < <(printf '%s' "$stripped" | perl -pe 's/(\|\||&&|[;&|()\n])/\n/g' | sed -E 's/^[[:space:]]+//')

block() {
  echo "Blocked: $1 — pushing to main and deploying to prod go through the /deploy skill (user's rule, 2026-12-11). Invoke /deploy; it runs \`.claude/hooks/require-deploy-skill.sh mark\` at Step 3, which unlocks this for 2 h — run \`mark\` as its OWN call, never \`mark … && git push\` (this hook reads the whole command first, §7.409). The user can always run it themselves with a leading !." >&2
  exit 2
}

block_prototype() {
  echo "Blocked: git push of $1 — a prototype/ branch is a throwaway and stays local. Rebuild the variant the user picked on a normal branch (/prototype-ui, step 6)." >&2
  exit 2
}

migrations_ready() (
  [[ "${SWIMSYNC_UNATTENDED:-}" != 1 && -z "${SUPABASE_WORKDIR:-}" ]] || exit 1
  cd "$(git rev-parse --show-toplevel)" || exit 1
  versions="$(git ls-tree --name-only "$1:supabase/migrations" | sed -nE 's/^([0-9]+)_.*\.sql$/\1/p')" || exit 1
  [[ -n "$versions" ]] || exit 1
  python3 - "$versions" <<'PY'
import json, subprocess, sys

command = ["supabase", "migration", "list", "--remote=cdmjeyauhxcgulhbxmsb", "--output-format", "json"]
try:
    listing = json.loads(subprocess.check_output(command, stdin=subprocess.DEVNULL, timeout=10))
    if not listing["target"]["kind"] or listing["target"]["kind"] == "local":
        sys.exit("Expected remote migration history")
    missing = set(sys.argv[1].splitlines()) - {row["remote"] for row in listing["migrations"]}
except subprocess.TimeoutExpired:
    sys.exit("Migration check timed out")
except (OSError, subprocess.CalledProcessError, ValueError, KeyError, TypeError):
    sys.exit("Could not read remote migration history")
if missing:
    sys.exit("Missing migrations: " + ", ".join(sorted(missing)))
PY
)

marker_ok() {
  local m; m="$(marker_path)"
  [[ -f "$m" ]] || return 1
  local msha mts base; read -r msha mts base <"$m" || return 1
  [[ "$mts" =~ ^[0-9]+$ && "$msha" =~ ^[0-9a-f]{40}$ ]] || return 1
  [[ "$base" =~ ^[0-9a-f]{40}$ && "$base" == "$(git rev-parse --verify refs/remotes/origin/main)" ]] || { echo "Deployment base changed" >&2; return 1; }
  (( $(date +%s) - mts <= TTL_SECS )) || return 1
  if [[ -z "${1:-}" ]]; then
    [[ "$msha" == "$(git rev-parse HEAD)" ]] || { echo "HEAD differs from the marked revision" >&2; return 1; }
    git diff --quiet "$msha" -- ':(top)supabase' || { echo "Supabase files changed after review" >&2; return 1; }
    local extras
    extras="$(git ls-files --others --exclude-standard -- ':(top)supabase')" || return 1
    [[ -z "$extras" ]] || { echo "Untracked Supabase files after review" >&2; return 1; }
    return 0
  fi
  migrations_ready "$1" || { echo "Blocked: cannot confirm all migrations for ${1:0:8} on production. Check /deploy Step 3c." >&2; exit 2; }
  [[ "$1" == "$msha" ]] && return 0
  git merge-base --is-ancestor "$1" "$msha" 2>/dev/null && "$comparison" --gate "$1"
}

production_call() {
  [[ ${#segs[@]} == 1 && "$1" == 0 ]] || block "run each production command alone in the reviewed checkout"
}

for seg in ${segs[@]+"${segs[@]}"}; do
  [[ -z "$seg" ]] && continue
  read -r -a w <<<"$seg"
  i=0; while [[ $i -lt ${#w[@]} && "${w[$i]}" == *=* && "${w[$i]}" != -* ]]; do i=$((i+1)); done
  [[ $i -ge ${#w[@]} ]] && continue

  if [[ "${w[$i]}" == "git" ]]; then
    j=$((i+1)); gitc=()
    while [[ $j -lt ${#w[@]} && "${w[$j]}" == -* ]]; do
      if [[ "${w[$j]}" == "-C" ]]; then gitc+=(-C "${w[$((j+1))]:-.}"); j=$((j+2)); else j=$((j+1)); fi
    done
    [[ "${w[$j]:-}" == "push" ]] || continue
    args=(); allref=0
    for a in "${w[@]:$((j+1))}"; do
      case "$a" in --all|--mirror|--branches) allref=1 ;; -*) ;; *) args+=("$a") ;; esac
    done
    here="$(git ${gitc[@]+"${gitc[@]}"} rev-parse --abbrev-ref HEAD 2>/dev/null || true)"
    (( allref )) && [[ -n "$(git ${gitc[@]+"${gitc[@]}"} for-each-ref refs/heads/prototype/)" ]] && block_prototype "every branch, prototype/ ones included"
    [[ ${#args[@]} -le 1 && "$here" == prototype/* ]] && block_prototype "$here"
    for r in ${args[@]+"${args[@]:1}"}; do
      r="${r#+}"; [[ "$r" == :* ]] && continue
      for side in "${r%%:*}" "${r##*:}"; do
        [[ "$side" == HEAD || "$side" == @ ]] && side="$here"
        [[ "${side#refs/heads/}" == prototype/* ]] && block_prototype "$side"
      done
    done
    src=""; tomain=0
    (( allref )) && { tomain=1; src=main; }
    if [[ ${#args[@]} -le 1 ]]; then
      [[ "$(git ${gitc[@]+"${gitc[@]}"} rev-parse --abbrev-ref HEAD 2>/dev/null)" == "main" ]] && { tomain=1; src=HEAD; }
    else
      for r in ${args[@]+"${args[@]:1}"}; do
        r="${r#+}"
        if [[ "$r" == *:* ]]; then
          dst="${r##*:}"
          if [[ "$dst" == "main" || "$dst" == "refs/heads/main" ]]; then
            [[ -z "${r%%:*}" ]] && block "git push that DELETES main"
            tomain=1; src="${r%%:*}"
          fi
        elif [[ "$r" == "main" || "$r" == "refs/heads/main" ]]; then tomain=1; src=main
        fi
      done
    fi
    (( tomain )) || continue
    production_call "$i"
    [[ "$(git ${gitc[@]+"${gitc[@]}"} rev-parse --absolute-git-dir)" == "$(git rev-parse --absolute-git-dir)" ]] || block "push from another checkout"
    sha="$(git ${gitc[@]+"${gitc[@]}"} rev-parse --verify -q "${src:-HEAD}^{commit}" 2>/dev/null || true)"
    [[ -n "$sha" ]] || block "git push to main (could not resolve '${src}')"
    marker_ok "$sha" || block "git push of ${sha:0:8} to main"
    continue
  fi

  if [[ "${w[$i]}" == "supabase" || "${w[$i]}" == */supabase ]]; then
    rest=" ${w[*]:$((i+1))} "
    [[ "$rest" == *" --help "* || "$rest" == *" -h "* ]] && continue
    if [[ "$rest" =~ [[:space:]]functions[[:space:]]+deploy([[:space:]]|$) ]]; then
      production_call "$i"
      [[ -z "${SUPABASE_WORKDIR:-}" && "$rest" != *" --workdir"* ]] || block "deploy from the reviewed checkout without cd or --workdir"
      marker_ok "" || block "supabase functions deploy"
    elif [[ "$rest" =~ [[:space:]]db[[:space:]]+push([[:space:]]|$) ]]; then
      [[ "$rest" == *" --dry-run "* ]] && continue
      if [[ "$rest" =~ [[:space:]]--(remote|linked|db-url)([=[:space:]]|$) ]]; then
        production_call "$i"
        [[ -z "${SUPABASE_WORKDIR:-}" && "$rest" != *" --workdir"* ]] || block "deploy from the reviewed checkout without cd or --workdir"
        marker_ok "" || block "supabase db push to prod"
      fi
    fi
  fi
done
exit 0
