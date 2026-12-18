#!/usr/bin/env bash
set -euo pipefail

TTL_SECS=7200

marker_path() { printf '%s/swimsync-deploy-ok' "$(git rev-parse --absolute-git-dir)"; }

nightly_after() {
  local file="$1" seen got id conclusion
  seen="$(awk -F'\t' '$1 == "nightly" { print $2 }' "$file")"
  if [[ -z "$seen" ]]; then echo "✗ drivers: this record names no nightly (an older runner wrote it) — re-run scripts/run-change-drivers.sh"; return 1; fi
  [[ "$seen" == none ]] && return 0
  got="${RDS_NIGHTLY-$(perl -e 'alarm 20; exec @ARGV' gh run list --workflow=ui-drivers.yml --event=schedule --status=completed --limit=10 \
    --json databaseId,conclusion --jq '[.[] | select(.conclusion == "success" or .conclusion == "failure")][0] | "\(.databaseId) \(.conclusion)"' 2>/dev/null || true)}"
  read -r id conclusion <<<"$got"
  if [[ ! "${id:-}" =~ ^[0-9]+$ ]]; then echo "⚠ drivers: could not read the last nightly, so a red one since this record is not ruled out"; return 0; fi
  if [[ "$id" != "$seen" && "$conclusion" == failure ]]; then
    echo "✗ drivers: nightly $id is red and this record read $seen — re-run scripts/run-change-drivers.sh, which adds its failing drivers"
    return 1
  fi
}

driver_evidence() {
  local sha="$1" from file base
  from="$(git merge-base origin/main "$sha" 2>/dev/null)" || { echo "✗ drivers: cannot read origin/main, so cannot say whether this changes an app"; return 1; }
  git diff --quiet "$from" "$sha" -- :/SwimSyncApp :/SwimSyncAdmin && return 0
  file="$(git rev-parse --git-common-dir)/swimsync-drivers/$(git rev-parse "$sha^{tree}")"
  if [[ -f "$file" && "$(tail -1 "$file")" == COMPLETE ]]; then
    base="$(awk -F'\t' '$1 == "base" { print $2 }' "$file")"
    if grep -q $'^offline\t' "$file"; then
      echo "✗ drivers: recorded with --offline, so the last nightly's reds were never added — re-run scripts/run-change-drivers.sh online"
      return 1
    fi
    if [[ "$base" == "$from" ]]; then
      nightly_after "$file" || return 1
      if grep -q $'^over-cap\t' "$file"; then
        echo "↷ drivers: over the cap on this exact tree, $(grep -c 'PASS$' "$file" || true) red-nightly driver(s) passed; the next nightly checks the rest"
      else
        echo "✓ drivers: $(grep -c 'PASS$' "$file" || true) passed on this exact tree"
      fi
      return 0
    fi
  fi
  echo "✗ drivers: this changes an app and no UI-driver pass is recorded for its tree — scripts/run-change-drivers.sh"
  return 1
}

if [[ "${1:-}" == "mark" ]]; then
  sha="$(git rev-parse "${2:-HEAD}")"
  waived=""
  if [[ "${3:-}" == "--waived" ]]; then
    waived="${4:-}"
    [[ -n "${waived// /}" ]] || { echo "✗ --waived needs the user's own words: mark <sha> --waived \"<what they said>\"" >&2; exit 1; }
  elif [[ -n "${3:-}" ]]; then
    echo "usage: require-deploy-skill.sh mark [<sha>] [--waived \"<the user's words>\"]" >&2; exit 1
  fi
  if ! driver_evidence "$sha"; then
    if [[ -z "$waived" ]]; then
      echo "✗ not marked. Run the drivers, or only on the user's word: mark ${sha:0:8} --waived \"<what they said>\"" >&2
      exit 1
    fi
    log="$(git rev-parse --git-common-dir)/swimsync-drivers/waivers.log"
    mkdir -p "$(dirname "$log")"
    printf '%s\t%s\t%s\n' "$(date -u +%FT%TZ)" "$sha" "$waived" >>"$log"
    echo "↷ drivers waived by the user: $waived"
  fi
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
  s/([\x27"])([\w.\/:+@-]+)\1/$2/g;                                    # a quoted bare word, such as a ref
  s/\x27[^\x27]*\x27//g;                                              # single-quoted text
  s/"(?:[^"\\]|\\.)*"//g;                                             # double-quoted text
')"

segs=()
while IFS= read -r line || [[ -n "$line" ]]; do segs+=("$line"); done < <(printf '%s' "$stripped" | perl -pe 's/(\|\||&&|[;|()\n])/\n/g' | sed -E 's/^[[:space:]]+//')

block() {
  echo "Blocked: $1 — pushing to main and deploying to prod go through the /deploy skill (user's rule, 2026-12-11). Invoke /deploy; it runs \`.claude/hooks/require-deploy-skill.sh mark\` at Step 3, which unlocks this for 2 h — run \`mark\` as its OWN call, never \`mark … && git push\` (this hook reads the whole command first, §7.409). The user can always run it themselves with a leading !." >&2
  exit 2
}

block_prototype() {
  echo "Blocked: git push of $1 — a prototype/ branch is a throwaway and stays local. Rebuild the variant the user picked on a normal branch (/prototype-ui, step 6)." >&2
  exit 2
}

marker_ok() {
  local m; m="$(marker_path)"
  [[ -f "$m" ]] || return 1
  local msha mts; read -r msha mts <"$m" || return 1
  [[ "$mts" =~ ^[0-9]+$ && "$msha" =~ ^[0-9a-f]{40}$ ]] || return 1
  (( $(date +%s) - mts <= TTL_SECS )) || return 1
  [[ -z "${1:-}" ]] && return 0
  [[ "$1" == "$msha" ]] && return 0
  git merge-base --is-ancestor "$1" "$msha" 2>/dev/null || return 1
  driver_evidence "$1" >/dev/null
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
    sha="$(git ${gitc[@]+"${gitc[@]}"} rev-parse --verify -q "${src:-HEAD}^{commit}" 2>/dev/null || true)"
    [[ -n "$sha" ]] || block "git push to main (could not resolve '${src}')"
    marker_ok "$sha" || block "git push of ${sha:0:8} to main"
    continue
  fi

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
