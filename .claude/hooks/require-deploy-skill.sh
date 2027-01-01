#!/usr/bin/env bash
set -euo pipefail

TTL_SECS=7200

marker_path() { printf '%s/swimsync-deploy-ok' "$(git rev-parse --absolute-git-dir)"; }
comparison="$(cd "$(dirname "$0")/../.." && pwd)/scripts/compare-billing.sh"

if [[ "${1:-}" == "mark" ]]; then
  scope=()
  if [[ "${2:-}" == --billing ]]; then scope=(--billing); shift; fi
  if (( $# > 2 )) || [[ "${2:-HEAD}" == -* ]]; then
    echo "usage: require-deploy-skill.sh mark [--billing] [<sha>]" >&2
    exit 1
  fi
  sha="$(git rev-parse --verify "${2:-HEAD}^{commit}")"
  rm -f "$(marker_path)"
  "$comparison" --gate "$sha" --mark "$(marker_path)" ${scope[@]+"${scope[@]}"}
  echo "✓ /deploy gate marked for ${sha:0:8} — push to main / functions deploy / db push --remote allowed for 2 h"
  exit 0
fi
if [[ "${1:-}" == "clear" ]]; then
  rm -f "$(marker_path)"; echo "✓ /deploy gate cleared"; exit 0
fi

cmd="$(jq -r '.tool_input.command // empty')"
[[ -z "$cmd" ]] && exit 0

stripped="$(printf '%s' "$cmd" | perl -0777 -pe '
  our @inner;
  sub bare {
    my $t = shift;
    $t =~ s{\\\n}{}g;
    if ($t =~ m{^"}) {
      push @inner, $1 =~ s{(\x27[^\x27]*\x27)}{bare($1)}ger while $t =~ m{\$\(([^()]*)\)}g;
    }
    $t =~ s{^\$?([\x27"])(.*)\1$}{$2}s or $t =~ s{^\\}{};
    return $t =~ s{[\s;&|()]}{?}gr;
  }
  my $q = qr{\$?\x27(?:(?<=\$\x27)(?:[^\x27\\]|\\.)*|(?<!\$\x27)[^\x27]*)\x27|"(?:[^"\\]|\\.)*"|\\.}s;
  my $comment = qr{(?<![^\s;&|()])(?<![^\s;&|()]\\\n)#[^\n]*(?:\n[ \t]*#[^\n]*)*};
  my $delimiter = qr{(?|\x27([^\x27\n]+)\x27|"([^"\\\n]+)"|\\?([^\s;&|()<>\x27"`\\]+))(?![^\s;&|()<>`])};
  my $plain = qr{\x27(?:[^\x27<]|<(?!<))*\x27|"(?:[^"\\<]|\\.|<(?!<))*"}s;
  s{(?:$plain|$comment)(*SKIP)(*FAIL)|(?<!<)<<(-)?[ \t]*$delimiter((?:$comment|$q|[^\n\\])*+)\n(?:.*?\n)??(?(1)\t*)\2(?=\n|\z)}{$3}gs;
  s{$comment|(\\\n)|($q)|(?:(?<![^\s;&|()<>])\d+)?(?:&>>?|<<<|<>|[<>]&|>>|>|<)[|!]?[ \t]*(?:$q|[^\s;&|()<>\x27"`\\])+}{$1 ? "" : defined $2 ? bare($2) : " "}gse;
  1 while s{\$\(([^()]*)\)}{push @inner, $1; "\$?"}ge;
  $_ = join "\n", $_, @inner;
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
  local msha mts main tag live evidence; read -r msha mts main tag live evidence <"$m" || return 1
  [[ "$mts" =~ ^[0-9]+$ && "$msha" =~ ^[0-9a-f]{40}$ ]] || return 1
  [[ "$main $tag $live $evidence" =~ ^([0-9a-f]{40}\ ){3}(none|[0-9a-f]{64})$ ]] || { echo "Mark the release again" >&2; return 1; }
  (( $(date +%s) - mts <= TTL_SECS )) || return 1
  "$comparison" --recheck "$msha" "$main" "$tag" "$live" "$evidence" >&2 || return 1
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
  [[ "$evidence" == none ]] || { echo "Push the exact compared commit" >&2; return 1; }
  git merge-base --is-ancestor "$1" "$msha" 2>/dev/null && "$comparison" --gate "$1"
}

production_call() {
  [[ ${#segs[@]} == 1 && "$1" == 0 ]] || block "run each production command alone in the reviewed checkout"
  local rest reviewed='>[|!&]?[[:space:]]*[^[:space:]]*supabase/'
  rest="$(sed -E 's#>>?[|!&]?[[:space:]]*[[:alnum:]_./-]+([[:space:]]|$)#\1#g' <<<"$cmd")"
  [[ "$rest" != *">"* && ! "$(tr A-Z a-z <<<"$cmd")" =~ $reviewed ]] || block "send output to a plain path outside supabase/, without quotes or variables"
  rest="$(sed -E 's#>&[0-9-]##g' <<<"$cmd")"
  [[ "$rest" != *">"* || "$(git rev-parse --show-prefix)" != supabase/* ]] || block "run from the repository root to write output to a file"
}

for seg in ${segs[@]+"${segs[@]}"}; do
  [[ -z "$seg" ]] && continue
  read -r -a w <<<"$seg"
  i=0; while [[ $i -lt ${#w[@]} && "${w[$i]}" == *=* && "${w[$i]}" != -* ]]; do i=$((i+1)); done
  [[ $i -ge ${#w[@]} ]] && continue

  if [[ "${w[$i]}" == "git" ]]; then
    j=$((i+1)); gitc=()
    while [[ $j -lt ${#w[@]} && "${w[$j]}" == -* ]]; do
      case "${w[$j]}" in
        -C) gitc+=(-C "${w[$((j+1))]:-.}"); j=$((j+2)) ;;
        --git-dir|--work-tree) gitc+=("${w[$j]}" "${w[$((j+1))]:-.}"); j=$((j+2)) ;;
        --git-dir=*|--work-tree=*) gitc+=("${w[$j]}"); j=$((j+1)) ;;
        -c|--namespace|--config-env) j=$((j+2)) ;;
        *) j=$((j+1)) ;;
      esac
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
        [[ "$side" == *[\$\`]* && "$here" == prototype/* ]] && block_prototype "$here"
        [[ "${side#refs/heads/}" == prototype/* ]] && block_prototype "$side"
      done
    done
    src=""; tomain=0
    (( allref )) && { tomain=1; src=main; }
    if [[ ${#args[@]} -le 1 ]]; then
      [[ "$here" == main || -z "$here" ]] && { tomain=1; src=HEAD; }
    else
      for r in ${args[@]+"${args[@]:1}"}; do
        r="${r#+}"
        if [[ "$r" == *[\$\`]* && ( "$here" == main || -z "$here" || "$r" == *main* || "$r" == *:*[\$\`]* ) ]]; then tomain=1; src="$r"
        elif [[ "$r" == HEAD || "$r" == @ ]]; then
          [[ "$here" == main || -z "$here" ]] && { tomain=1; src=HEAD; }
        elif [[ "$r" == *:* ]]; then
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
    [[ "$(git rev-parse --verify -q "${src:-HEAD}^{commit}")" == "$sha" ]] || block "git push to main ('${src}' moved during the check)"
    continue
  fi

  cf='^((.*/)?(wrangler2?|opennextjs-cloudflare)|@opennextjs/cloudflare)(@.*)?$'
  k=$i
  case "${w[$k]}" in
    npx|npm|pnpm|pnpx|yarn|bun|bunx) while [[ $k -lt ${#w[@]} && ! "${w[$k]}" =~ $cf ]]; do k=$((k+1)); done ;;
  esac
  if [[ "${w[$k]:-}" =~ $cf ]]; then
    rest=" ${w[*]:$((k+1))} "
    [[ "$rest" == " deploy --dry-run " ]] && continue
    [[ "$rest" =~ [[:space:]](deploy|publish|upload|rollback|delete|put|bulk|triggers)[[:space:]] ]] \
      && block "Cloudflare ${BASH_REMATCH[1]} — Cloudflare builds the live sites from main, never from this Mac"
    continue
  fi

  if [[ "${w[$i]}" == "supabase" || "${w[$i]}" == */supabase ]]; then
    rest=" ${w[*]:$((i+1))} "
    [[ "$rest" == *" --help "* || "$rest" == *" -h "* ]] && continue
    if [[ "$rest" =~ [[:space:]]functions[[:space:]]+deploy([[:space:]]|$) ]]; then
      production_call "$i"
      [[ "$rest" =~ [[:space:]]functions[[:space:]]+deploy[[:space:]]+[[:alnum:]][[:alnum:]_-]*[[:space:]] ]] || block "put the literal function name straight after supabase functions deploy"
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
