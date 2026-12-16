#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
INDEX=features/INDEX.tsv

usage() {
  echo "usage: scripts/check-feature-maps.sh                 check features/INDEX.tsv against the maps and the tree"
  echo "       scripts/check-feature-maps.sh --show [<base>]  print the Gotchas of every map your changes touch (base: HEAD)"
}

problems() {
  local index="$1" glob map rest n=0 m
  while IFS=$'\t' read -r glob map rest || [[ -n "$glob" ]]; do
    n=$((n + 1))
    if [[ -z "$glob" || -z "$map" || -n "$rest" ]]; then
      echo "line $n: want exactly <glob><TAB><map>"
      continue
    fi
    if [[ ! -f "$map" ]]; then
      echo "line $n: no such map: $map"
    elif ! grep -qx '## Gotchas' "$map"; then
      echo "line $n: $map has no '## Gotchas' section"
    fi
    [[ -n "$(git ls-files -- ":(glob)$glob")" ]] || echo "line $n: glob matches no tracked file: $glob"
  done <"$index"
  for m in features/*.md; do
    awk -F'\t' -v m="$m" '$2 == m { f = 1 } END { exit !f }' "$index" || echo "not indexed: $m"
  done
}

show() {
  local base="$1" map glob changed found=0
  git rev-parse --verify --quiet "$base^{commit}" >/dev/null || { echo "✗ no such commit: $base" >&2; exit 2; }
  while IFS= read -r map; do
    local specs=()
    while IFS= read -r glob; do specs+=(":(glob)$glob"); done \
      < <(awk -F'\t' -v m="$map" '$2 == m { print $1 }' "$INDEX")
    changed="$(git diff --name-only "$base" -- "${specs[@]}"; git ls-files --others --exclude-standard -- "${specs[@]}")"
    [[ -n "$changed" ]] || continue
    found=1
    echo "=== $map — touched by:"
    sort -u <<<"$changed" | awk 'NR <= 3 { print "      " $0 } END { if (NR > 3) print "      … and " NR - 3 " more" }'
    awk '/^## /{ p = ($0 == "## Gotchas"); next } p' "$map"
  done < <(cut -f2 "$INDEX" | sort -u)
  ((found)) || echo "no feature map covers these changes"
}

case "${1:-}" in
  "") ;;
  --show) show "${2:-HEAD}"; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

probe="$(mktemp)"
trap 'rm -f "$probe"' EXIT
printf 'no/such/dir/**\tfeatures/billing.md\nscripts/**\tfeatures/no-such-map.md\nscripts/**\n' >"$probe"
out="$(problems "$probe")"
for want in 'glob matches no tracked file: no/such/dir/**' 'no such map: features/no-such-map.md' \
  'line 3: want exactly' 'not indexed: features/shell.md'; do
  [[ "$out" == *"$want"* ]] || { echo "✗ check-feature-maps self-test: missed '$want'" >&2; exit 2; }
done

out="$(problems "$INDEX")"
if [[ -n "$out" ]]; then
  echo "✗ features/INDEX.tsv is out of step — fix the glob or the map it names:"
  sed 's/^/  /' <<<"$out"
  exit 1
fi
echo "✓ every feature map is indexed and every glob matches a tracked file ($(wc -l <"$INDEX" | tr -d ' ') rows)"
