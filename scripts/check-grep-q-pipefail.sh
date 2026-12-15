#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PIPE_RE='(^|[^|])\|[[:space:]]*grep([[:space:]]+-[A-Za-z]+)*[[:space:]]+(-[A-Za-z]*q[A-Za-z]*|--quiet|--silent)([[:space:]]|$)'
PIPEFAIL_RE='^[[:space:]]*set[[:space:]].*pipefail'
MARK_RE='# grep-q-ok:[[:space:]]*[^[:space:]]'

scan() {
  PIPE_RE="$PIPE_RE" MARK_RE="$MARK_RE" perl -ne '
    BEGIN { $p = qr/$ENV{PIPE_RE}/; $m = qr/$ENV{MARK_RE}/ }
    next if /$m/;
    ($c = $_) =~ s/^[[:space:]]*#.*$//;
    $c =~ s/[[:space:]]#.*$//;
    print "$.\t$_" if $c =~ $p;
  '
}

MUST_FLAG=(
  'x | grep -q foo'                 # grep-q-ok: self-test probe
  'x|grep -qE foo'                  # grep-q-ok: self-test probe
  'x | grep -Eq foo'                # grep-q-ok: self-test probe
  'x | grep -vqF foo'               # grep-q-ok: self-test probe
  'x | grep -E a | grep -qE b'      # grep-q-ok: self-test probe
  'x | grep --quiet foo'            # grep-q-ok: self-test probe
  'x | grep -i -q foo'              # grep-q-ok: self-test probe
)
MUST_PASS=(
  'grep -q foo <(x)'
  'grep -q foo <<<"$x"'
  'x | grep foo >/dev/null'
  'x || grep -q foo'
  'x | grep -c foo'
  '# x | grep -q foo'               # grep-q-ok: self-test probe (a comment line)
  'y  # x | grep -q foo'
  'x | grep -E "^-q"'
  'x | grep -q foo  # grep-q-ok: input is one line'
)
for probe in "${MUST_FLAG[@]}"; do
  [[ -n "$(scan <<<"$probe")" ]] \
    || { echo "✗ check-grep-q-pipefail self-test: missed '$probe'" >&2; exit 2; }
done
for probe in "${MUST_PASS[@]}"; do
  if [[ -n "$(scan <<<"$probe")" ]]; then
    echo "✗ check-grep-q-pipefail self-test: flagged safe '$probe'" >&2; exit 2
  fi
done

if (($# > 0)); then
  FILES=("$@")
else
  FILES=()
  while IFS= read -r f; do [[ -f "$f" ]] && FILES+=("$f"); done < <(git ls-files '*.sh')
  ((${#FILES[@]} > 0)) || { echo "✗ check-grep-q-pipefail: no *.sh files found" >&2; exit 2; }
fi

bad=0 scanned=0
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ check-grep-q-pipefail: no such file $f" >&2; exit 2; }
  grep -qE -- "$PIPEFAIL_RE" "$f" || continue
  scanned=$((scanned + 1))
  hits="$(scan <"$f")"
  [[ -z "$hits" ]] && continue
  bad=1
  while IFS=$'\t' read -r n line; do
    echo "✗ $f:$n: pipes into grep -q under pipefail (§7.339): $(sed -E 's/^[[:space:]]+//' <<<"$line")"
  done <<<"$hits"
done

if ((bad)); then
  echo "Fix: grep -q PAT <(cmd), a here-string of a captured variable, or cmd | grep PAT >/dev/null." >&2
  echo "Or mark the line: # grep-q-ok: <why>" >&2
  exit 1
fi
echo "✓ no '| grep -q' under pipefail ($scanned scripts)"
