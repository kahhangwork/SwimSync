#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

DEFAULT_SCAN=1
if (($# > 0)); then
  DEFAULT_SCAN=0
  FILES=("$@")
else
  FILES=()
  while IFS= read -r f; do FILES+=("$ROOT/$f"); done < <(
    git -C "$ROOT" ls-files -- SwimChapterApp SwimChapterAdmin |
      grep -E '\.(ts|tsx|js|jsx|mjs|cjs)$' |
      grep -vE '\.(test|spec)\.[a-z]+$|(^|/)(__tests__|__mocks__|e2e)/|\.d\.ts$' | sort)
fi

scan() {
  awk -v strip="${SG_DATE_STRIP:-0}" '
    BEGIN { mode = "code"; sp = 0 }
    {
      s = $0; n = length(s); out = ""; i = 1
      if (mode == "sq" || mode == "dq" || mode == "re") mode = "code"  # never span a line
      prev = ""                                                     # last non-blank code char
      while (i <= n) {
        c = substr(s, i, 1); d = substr(s, i + 1, 1)
        if (mode == "block") {
          if (c == "*" && d == "/") { out = out "  "; i += 2; mode = "code"; continue }
          out = out " "; i++; continue
        }
        if (mode == "sq" || mode == "dq") {
          out = out c
          if (c == "\\") { out = out d; i += 2; continue }
          if ((mode == "sq" && c == "\047") || (mode == "dq" && c == "\"")) { mode = "code"; prev = c }
          i++; continue
        }
        if (mode == "re") {
          out = out c
          if (c == "\\") { out = out d; i += 2; continue }
          if (c == "[") incls = 1; else if (c == "]") incls = 0
          else if (c == "/" && !incls) { mode = "code"; prev = "a" }
          i++; continue
        }
        if (mode == "tmpl") {
          out = out c
          if (c == "\\") { out = out d; i += 2; continue }
          if (c == "`") { mode = "code"; prev = c; i++; continue }
          if (c == "$" && d == "{") { out = out d; i += 2; sp++; bc[sp] = 0; mode = "code"; prev = "{"; continue }
          i++; continue
        }
        # mode == "code"
        if (c == "/" && d == "/") { while (i <= n) { out = out " "; i++ }; break }
        if (c == "/" && d == "*") { out = out "  "; i += 2; mode = "block"; continue }
        if (c == "/" && (prev == "" || index("(,=:[!&|?{};+-*%~^", prev) > 0)) {
          out = out c; i++; mode = "re"; incls = 0; continue
        }
        if (c == "\047") { mode = "sq" } else if (c == "\"") { mode = "dq" } else if (c == "`") { mode = "tmpl" }
        else if (c == "{" && sp > 0) { bc[sp]++ }
        else if (c == "}" && sp > 0) {
          if (bc[sp] == 0) { sp--; out = out c; i++; mode = "tmpl"; continue }
          bc[sp]--
        }
        out = out c
        if (c != " " && c != "\t") prev = c
        i++
      }
      if (strip) { print out; next }
      if ($0 ~ /\/\/[ \t]*sg-date-ok:[ \t]*[^ \t]/) next
      tag = ""
      if (out ~ /(slice|substring|substr)\([ \t]*0[ \t]*,[ \t]*10[ \t]*\)/ ||
          out ~ /split\([ \t]*["\047`]T["\047`][ \t]*\)/) tag = "utc-cut"
      else if (out ~ /T(00:00(:00)?|23:59(:59)?)(\.[0-9]+)?["\047`]/) tag = "zoneless-midnight §7.227"
      else if (out ~ /useState(<[^>]*>)?\([ \t]*(\(\)[ \t]*=>[ \t]*)?(startOfWeek|mondayForOffset|addDays)\(/) tag = "week-in-useState §7.95"
      if (tag != "") {
        sub(/^[ \t]+/, "", out); sub(/[ \t]+$/, "", out)
        print NR ":[" tag "] " substr(out, 1, 100)
      }
    }' "$1"
}

canary=$(scan <(printf '%s\n' 'const u = "https://a"; const d = s.slice(0, 10);' '// s.split("T")[0]' '/* x.slice(0, 10) */') || true)
[[ "$canary" == "1:"* && "$canary" != *$'\n'* ]] || {
  echo "✗ the scanner failed its canary (got: ${canary:-nothing}) — the check is broken" >&2
  exit 2
}

T=0; H=0; hits=""
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ no such file: $f" >&2; exit 2; }
  T=$((T + 1))
  while IFS= read -r m; do
    [[ -z "$m" ]] && continue
    H=$((H + 1))
    hits+="    ${f#"$ROOT"/}:${m%%:*}: ${m#*:}"$'\n'
  done < <(scan "$f")
done

echo "scanned $T app source files, $H date hazard(s)"

if ((DEFAULT_SCAN)) && ((T < 500)); then
  echo "✗ scanned too little (need ≥500 files) — the check is broken" >&2
  exit 2
fi

if [[ -n "$hits" ]]; then
  echo "✗ a date hazard (§7.7 family):"
  printf '%s' "$hits"
  cat <<'MSG'

[utc-cut] Take the SGT date instead: toSgDate(x) for logic (guard a null first — §7.229),
formatSgStamp(x, opts) for display.
[zoneless-midnight] `${d}T00:00:00` is the VIEWER's midnight: write `${d}T00:00:00+08:00` (§7.227).
[week-in-useState] A week captured at mount goes stale on a PWA open across Monday: hold an
offset from today and derive the week each render, as useWeek does (§7.95).

If the value is NOT a date hazard (a bare YYYY-MM-DD `date` column, the first ten rows of a list),
end the line with   // sg-date-ok: <why>
MSG
  exit 1
fi

echo "✓ no date hazard in either app (UTC cut, zoneless midnight, week in useState)"
