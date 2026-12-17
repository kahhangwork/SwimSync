#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

broken() {
  local file link
  while IFS= read -r line; do
    file="${line%%:*}" link="${line#*:}"
    [[ -e "$1/$link" ]] && continue
    case "$file" in
      supabase/migrations/* | supabase/rollback/* | docs/plans/*.json | docs/plans/*.tsv)
        [[ -e "$1/docs/plans/archive/${link#docs/plans/}" ]] && continue ;;
    esac
    echo "  $file → $link"
  done
}

unindexed() {
  diff <(sed -nE 's/^\| ([A-Za-z0-9_-]+\.md)[ ,].*/\1/p' "$1/README.md" | sort) \
    <(cd "$1" && ls ./*.md archive/*.md | sed 's#.*/##' | grep -vx README.md | sort) \
    | sed -nE 's/^< /  row with no file: /p; s/^> /  file with no row: /p' || true
}

probe="$(mktemp -d)"
trap 'rm -rf "$probe"' EXIT
mkdir -p "$probe/docs/plans/archive"
touch "$probe/docs/plans/OPEN.md" "$probe/docs/plans/archive/OLD.md"
got="$(printf '%s\n' 'PRD.md:docs/plans/OPEN.md' 'PRD.md:docs/plans/OLD.md' 'supabase/migrations/1.sql:docs/plans/OLD.md' 'supabase/migrations/1.sql:docs/plans/GONE.md' | broken "$probe")"
want=$'  PRD.md → docs/plans/OLD.md\n  supabase/migrations/1.sql → docs/plans/GONE.md'
[[ "$got" == "$want" ]] || { echo "✗ check-plan-links self-test: got '$got'" >&2; exit 2; }

printf '| OPEN.md | x |\n| TYPO.md | x |\n' >"$probe/docs/plans/README.md"
got="$(unindexed "$probe/docs/plans" | sort)"
want=$'  file with no row: OLD.md\n  row with no file: TYPO.md'
[[ "$got" == "$want" ]] || { echo "✗ check-plan-links index self-test: got '$got'" >&2; exit 2; }

links="$(git grep -IoE 'docs/plans/[A-Za-z0-9_./-]+\.(md|tsv|json|mjs)' -- ':!scripts/check-plan-links.sh' | sort -u)"
n="$(wc -l <<<"$links" | tr -d ' ')"
((n >= 100)) || { echo "✗ check-plan-links read only $n links — the scan is broken" >&2; exit 2; }
bad="$(broken . <<<"$links")"
if [[ -n "$bad" ]]; then
  echo "✗ a docs/plans link names no file. A finished plan lives in docs/plans/archive/ — repoint the link:"
  echo "$bad"
  exit 1
fi
rows="$(unindexed docs/plans)"
if [[ -n "$rows" ]]; then
  echo "✗ docs/plans/README.md and the plans differ:"
  echo "$rows"
  exit 1
fi
echo "✓ every docs/plans link resolves ($n links)"
