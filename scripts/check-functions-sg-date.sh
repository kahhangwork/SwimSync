#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

ALLOW=$'generate-invoices/dates.ts:formatDate\npublic-package/core.ts:validUntilPreview'

DEFAULT_SCAN=1
if (($# > 0)); then
  DEFAULT_SCAN=0
  FILES=("$@")
else
  FILES=()
  while IFS= read -r f; do FILES+=("$f"); done < <(
    find "$ROOT/supabase/functions" -name '*.ts' ! -name '*.test.ts' ! -name '*_test.ts' \
      ! -path '*/tests/*' | sort)
fi

scan() {
  awk '
    function count(s, c,   n) { n = gsub(c, "", s); return n }
    {
      raw = $0
      marked = (raw ~ /\/\/[ \t]*utc-date-ok:[ \t]*[^ \t]/)
      # strip /* … */ (possibly multi-line) and // comments
      line = ""; s = raw
      while (s != "") {
        if (inblock) {
          i = index(s, "*/"); if (i == 0) { s = ""; break }
          s = substr(s, i + 2); inblock = 0
        } else {
          i = index(s, "/*"); j = index(s, "//")
          if (j > 0 && (i == 0 || j < i)) { line = line substr(s, 1, j - 1); s = ""; break }
          if (i == 0) { line = line s; s = ""; break }
          line = line substr(s, 1, i - 1); s = substr(s, i + 2); inblock = 1
        }
      }
      # a named declaration opens a scope at the current depth
      name = ""
      if (match(line, /(^|[^A-Za-z0-9_$])function[ \t]*\*?[ \t]+[A-Za-z_$][A-Za-z0-9_$]*/)) {
        name = substr(line, RSTART, RLENGTH); sub(/.*function[ \t]*\*?[ \t]+/, "", name)
      } else if (match(line, /(const|let|var)[ \t]+[A-Za-z_$][A-Za-z0-9_$]*[ \t]*(:[^=]*)?=[ \t]*(async[ \t]*)?(\(|function|[A-Za-z_$][A-Za-z0-9_$]*[ \t]*=>)/)) {
        name = substr(line, RSTART, RLENGTH); sub(/^(const|let|var)[ \t]+/, "", name); sub(/[^A-Za-z0-9_$].*/, "", name)
      }
      if (name != "") { sp++; sname[sp] = name; sdepth[sp] = depth; sopen[sp] = 0 }

      cur = (sp > 0) ? sname[sp] : "-"
      if (!marked && (line ~ /slice\([ \t]*0[ \t]*,[ \t]*10[ \t]*\)/ || line ~ /split\([ \t]*["\047`]T["\047`][ \t]*\)[ \t]*\[[ \t]*0[ \t]*\]/)) {
        code = line; sub(/^[ \t]+/, "", code)
        print NR ":" cur ":[utc-cut] " substr(code, 1, 100)
      }
      if (!marked && line ~ /T(00:00(:00)?|23:59(:59)?)(\.[0-9]+)?["\047`]/) {
        code = line; sub(/^[ \t]+/, "", code)
        print NR ":" cur ":[zoneless-midnight §7.227] " substr(code, 1, 100)
      }

      depth += count(line, "[{]") - count(line, "[}]")
      while (sp > 0) {
        if (depth > sdepth[sp]) { sopen[sp] = 1; break }
        # a declaration that never opened a brace on its line (one-liner arrow) ends with it
        if (sopen[sp] || line ~ /;[ \t]*$/) { sp--; continue }
        break
      }
    }' "$1"
}

canary=$(scan <(printf '%s\n' 'const a = new Date(`${d}T00:00:00`);' 'const b = new Date(`${d}T00:00:00+08:00`);' 'const c = Date.parse(`${d}T00:00:00Z`);' '// `${d}T00:00:00`' 'const e = d + "T23:59:59.999";') | cut -d: -f1 | tr '\n' ' ')
[[ "$canary" == "1 5 " ]] || {
  echo "✗ the scanner failed its canary (hit lines: ${canary:-none}, want 1 5) — the check is broken" >&2
  exit 2
}

T=0; H=0; hits=""; allowed_seen=""
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ no such file: $f" >&2; exit 2; }
  case "$f" in
    */supabase/functions/*) rel=${f##*/supabase/functions/} ;;
    supabase/functions/*) rel=${f#supabase/functions/} ;;
    *) echo "✗ not under supabase/functions/: $f" >&2; exit 2 ;;
  esac
  T=$((T + 1))
  while IFS= read -r m; do
    [[ -z "$m" ]] && continue
    n=${m%%:*}; rest=${m#*:}; fn=${rest%%:*}; code=${rest#*:}
    if [[ "$code" == "[utc-cut]"* ]] && grep -qxF -- "$rel:$fn" <<< "$ALLOW" && ! grep -qxF -- "$rel:$fn" <<< "$allowed_seen"; then
      allowed_seen+="$rel:$fn"$'\n'; continue
    fi
    H=$((H + 1))
    hits+="    supabase/functions/$rel:$n ($fn): $code"$'\n'
  done < <(scan "$f")
done

echo "scanned $T edge-function files, $H date hazard(s) outside the allowlist"

if ((DEFAULT_SCAN)); then
  if ((T < 15)); then
    echo "✗ scanned too little (need ≥15 files) — the check is broken" >&2
    exit 2
  fi
  while IFS= read -r a; do
    grep -qxF -- "$a" <<< "$allowed_seen" || {
      echo "✗ allowlist entry '$a' matched nothing — stale, or function scoping is broken" >&2
      exit 2
    }
  done <<< "$ALLOW"
fi

if [[ -n "$hits" ]]; then
  echo "✗ a date hazard (§7.7 family):"
  printf '%s' "$hits"
  cat <<'MSG'

[utc-cut] A timestamp cut to its UTC date is a day behind SGT before 08:00. Take the SGT date
instead (toSgDate() in generate-invoices/dates.ts, or the Intl en-CA / Asia/Singapore pattern
beside it).
[zoneless-midnight] An edge function runs in UTC, so `${d}T00:00:00` is 08:00 in Singapore: write
`${d}T00:00:00+08:00`, or an explicit Z for pure calendar arithmetic (§7.227).

If the value is ALREADY a UTC calendar date (pure YYYY-MM-DD arithmetic at UTC midnight, no clock
read), end the line with   // utc-date-ok: <why>
MSG
  exit 1
fi

echo "✓ no edge function takes the UTC date of a timestamp or writes a zoneless midnight"
