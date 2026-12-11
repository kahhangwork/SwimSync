#!/usr/bin/env bash
# PreToolUse(Bash) hook: a push to `main` IS the app deploy, and `functions deploy` /
# `db push --remote` change prod — so Claude may run them only from inside the /deploy
# skill. (User's rule, 2026-12-11: a CLI-upgrade session shipped by mirroring /deploy's
# steps instead of invoking it.)
#
# HOW: /deploy runs `require-deploy-skill.sh mark` once its plan is printed (Step 3).
# That writes <git-dir>/swimsync-deploy-ok = "<sha> <epoch>" for the commit being
# deployed. This hook then allows, for 2 hours:
#   • git push to main          — only of the marked commit or an ANCESTOR of it
#                                 (the skill lands a migration commit first, then the rest)
#   • supabase functions deploy — always prod (hosted-only command)
#   • supabase db push          — when aimed at prod (--remote / --linked / --db-url),
#                                 not --dry-run; a bare v3 `db push` is LOCAL (§7.405)
# Everything else passes untouched. The marker lives in THIS checkout's git dir, so a
# sibling worktree's /deploy run does not unlock this one.
#
# Not a security boundary: Claude could run `mark` by hand. It is a forcing function —
# the block message names /deploy, and running `mark` outside the skill breaks the rule
# this hook exists for. The user's own `!` commands are never seen by hooks.
#
# Matches only REAL invocations in command position, like block-git-stash.sh: quoted
# text and heredoc bodies (commit messages, greps, echoes) are stripped first.
# Known gaps, accepted: a command hidden inside a quoted `bash -c "…"` is not seen, and
# `cd <dir> && git push …` resolves the pushed ref from the session's cwd, not <dir>
# (`git -C <dir> push` IS handled).
set -euo pipefail

TTL_SECS=7200

marker_path() { printf '%s/swimsync-deploy-ok' "$(git rev-parse --absolute-git-dir)"; }

if [[ "${1:-}" == "mark" ]]; then
  sha="$(git rev-parse "${2:-HEAD}")"
  printf '%s %s\n' "$sha" "$(date +%s)" >"$(marker_path)"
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
  s/\x27[^\x27]*\x27//g;                                              # single-quoted text
  s/"(?:[^"\\]|\\.)*"//g;                                             # double-quoted text
')"

# Split into simple commands on ; && || | ( ) and newlines; keep those in command position.
# (bash 3.2 on macOS: no mapfile, and an empty "${arr[@]}" trips set -u — hence the guards)
segs=()
while IFS= read -r line || [[ -n "$line" ]]; do segs+=("$line"); done < <(printf '%s' "$stripped" | perl -pe 's/(\|\||&&|[;|()\n])/\n/g' | sed -E 's/^[[:space:]]+//')

block() {
  echo "Blocked: $1 — pushing to main and deploying to prod go through the /deploy skill (user's rule, 2026-12-11). Invoke /deploy; it runs \`.claude/hooks/require-deploy-skill.sh mark\` at Step 3, which unlocks this for 2 h — run \`mark\` as its OWN call, never \`mark … && git push\` (this hook reads the whole command first, §7.409). The user can always run it themselves with a leading !." >&2
  exit 2
}

marker_ok() { # $1 = sha being pushed, or empty for "any"
  local m; m="$(marker_path)"
  [[ -f "$m" ]] || return 1
  local msha mts; read -r msha mts <"$m" || return 1
  [[ "$mts" =~ ^[0-9]+$ && "$msha" =~ ^[0-9a-f]{40}$ ]] || return 1   # corrupt marker → no unlock (never fail open)
  (( $(date +%s) - mts <= TTL_SECS )) || return 1
  [[ -z "${1:-}" ]] && return 0
  [[ "$1" == "$msha" ]] && return 0
  git merge-base --is-ancestor "$1" "$msha" 2>/dev/null
}

for seg in ${segs[@]+"${segs[@]}"}; do
  [[ -z "$seg" ]] && continue
  read -r -a w <<<"$seg"
  # skip leading env assignments (FOO=bar cmd …)
  i=0; while [[ $i -lt ${#w[@]} && "${w[$i]}" == *=* && "${w[$i]}" != -* ]]; do i=$((i+1)); done
  [[ $i -ge ${#w[@]} ]] && continue

  # ---- git push … main ----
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
    src=""; tomain=0
    (( allref )) && { tomain=1; src=main; }   # --all / --mirror push main as well
    if [[ ${#args[@]} -le 1 ]]; then   # `git push` / `git push origin` → the current branch
      [[ "$(git ${gitc[@]+"${gitc[@]}"} rev-parse --abbrev-ref HEAD 2>/dev/null)" == "main" ]] && { tomain=1; src=HEAD; }
    else
      for r in ${args[@]+"${args[@]:1}"}; do
        r="${r#+}"
        if [[ "$r" == *:* ]]; then
          dst="${r##*:}"
          if [[ "$dst" == "main" || "$dst" == "refs/heads/main" ]]; then
            [[ -z "${r%%:*}" ]] && block "git push that DELETES main"   # `:main` — never unlockable
            tomain=1; src="${r%%:*}"
          fi
        elif [[ "$r" == "main" || "$r" == "refs/heads/main" ]]; then tomain=1; src=main
        fi
      done
    fi
    (( tomain )) || continue
    sha="$(git ${gitc[@]+"${gitc[@]}"} rev-parse --verify -q "${src:-HEAD}^{commit}" 2>/dev/null || true)"
    [[ -n "$sha" ]] || block "git push to main (could not resolve '${src}')"
    marker_ok "$sha" || block "git push of ${sha:0:8} to main"
    continue
  fi

  # ---- supabase functions deploy / db push (prod) ----
  if [[ "${w[$i]}" == "supabase" || "${w[$i]}" == */supabase ]]; then
    rest=" ${w[*]:$((i+1))} "
    [[ "$rest" == *" --help "* || "$rest" == *" -h "* ]] && continue
    if [[ "$rest" =~ ^[[:space:]]*functions[[:space:]]+deploy([[:space:]]|$) ]]; then
      marker_ok "" || block "supabase functions deploy"
    elif [[ "$rest" =~ ^[[:space:]]*db[[:space:]]+push([[:space:]]|$) ]]; then
      [[ "$rest" == *" --dry-run "* ]] && continue
      if [[ "$rest" =~ [[:space:]]--(remote|linked|db-url)([=[:space:]]|$) ]]; then
        marker_ok "" || block "supabase db push to prod"
      fi
    fi
  fi
done
exit 0
