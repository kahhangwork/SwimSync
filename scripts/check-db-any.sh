#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
APPS=(SwimChapterApp SwimChapterAdmin supabase/functions)
BASE=${G6_BASE:-HEAD~1}
UPDATE=0
[[ "${1:-}" == "--update" ]] && UPDATE=1

count_app() {
  local app=$1
  (cd "$app" && git ls-files --cached --others --exclude-standard -- '*.ts' '*.tsx') |
    grep -vE '\.test\.tsx?$|(^|/)testing/|^lib/database\.types\.ts$|^_shared/database\.types\.ts$|^(generate-invoices|package-emails|credit-note-emails)/test/|^generate-invoices/bench/' |
    while IFS= read -r f; do [[ -f "$app/$f" ]] && printf '%s\n' "$f"; done |
    (cd "$app" && perl -ne '
      chomp; my $f = $_;
      open(my $h, "<", $f) or die "cannot read $f\n";
      local $/; my $src = <$h>; close $h;
      my $is_ov = ($f eq "lib/database.overrides.ts" || $f eq "_shared/database.overrides.ts");
      my ($n, $ex) = (0, 0);
      # The single fromJson cast: one marked line, in the overrides file only.
      if ($is_ov) { $ex++ while $src =~ s{^[^\n]*//\s*g6-exempt:\s*fromJson\b[^\n]*$}{}m; }
      # @ts-ignore / @ts-expect-error / @ts-nocheck LIVE in comments: count them on the
      # raw text, before comments are stripped (the first G6 never counted them).
      $n++ while $src =~ m{//\s*\@ts-(?:ignore|expect-error|nocheck)\b|/\*\s*\@ts-(?:ignore|expect-error|nocheck)\b}g;
      # Rule 4 reads module SPECIFIERS, which are strings: keep a copy from BEFORE the
      # string blanking below (blanking first made value imports invisible — review).
      my $raw = $src;
      # Strip comments and the CONTENT of '…' / "…" strings in ONE left-to-right pass,
      # so a `//` inside a string ("https://…" as any) is not taken for a comment.
      # Template literals are kept whole: code inside ${…} still counts.
      $src =~ s{("(?:[^"\\\n]|\\.)*")|(\x27(?:[^\x27\\\n]|\\.)*\x27)|(`(?:[^`\\]|\\.)*`)|(//[^\n]*)|(/\*.*?\*/)}{
        defined $1 ? q("") : defined $2 ? q(\x27\x27) : defined $3 ? $3 : defined $4 ? "" : ($5 =~ tr/\n//) x "\n"
      }gse;
      my $pat = qr/as\s+unknown\s+as\b|Record<\s*string\s*,\s*any\s*>|\btype\s+\w+(?:<[^>=]*>)?\s*=\s*any\b|\bas\s+any\b|:\s*any\b|<\s*any\b|,\s*any\s*[>,\]]|[|&]\s*any\b|\bany\[\]/;
      $n++ while $src =~ /$pat/g;
      my @bad;
      push @bad, $1 while $raw =~ /((?:import|export)\s+(?!type\b)[^;]*?\bfrom\s*["\x27][^"\x27]*database\.types["\x27])/gs;
      push @bad, $1 while $raw =~ /((?:import\s*\(|require\s*\(|import\s+)["\x27][^"\x27]*database\.types["\x27])/g;
      my $b = join(" | ", map { my $s = $_; $s =~ s/\s+/ /g; $s } @bad);
      print "$f\t$n\t$ex\t$b\n";
    ')
}

allowance_of() {
  sed -e 's/#.*//' -e '/^[[:space:]]*$/d'
}

fail=0
for app in "${APPS[@]}"; do
  af="$app/.db-any-allowance"
  counts=$(count_app "$app")
  [[ -n "$counts" ]] || { echo "✗ G6: no files found under $app" >&2; exit 2; }
  cur=""; [[ -f "$af" ]] && cur=$(allowance_of <"$af")

  while IFS=$'\t' read -r f n ex bad; do
    if [[ -n "$bad" ]]; then echo "✗ G6: $app/$f imports database.types as a VALUE — use \`import type\`: $bad"; fail=1; fi
    if ((ex > 1)); then echo "✗ G6: $app/$f has $ex '// g6-exempt: fromJson' lines — exactly one is allowed"; fail=1; fi
  done <<<"$counts"

  if ((UPDATE)); then
    [[ -f "$af" ]] && raised=$(awk -F'\t' 'NR==FNR { if ($0 != "") { split($0, a, " "); allow[a[1]] = a[2] }; next }
                        $2 > (allow[$1] + 0) { print "    " $1 ": " (allow[$1] + 0) " → " $2 }' \
             <(echo "$cur") <(echo "$counts")) || raised=""
    if [[ -n "$raised" ]]; then
      echo "✗ G6 --update refuses to RAISE $af:"; echo "$raised"; fail=1; continue
    fi
    {
      echo "# G6 allowance (scripts/check-db-any.sh): \`any\`-family casts per file, outside comments."
      echo "# Only ever LOWERED — regenerate with \`scripts/check-db-any.sh --update\`. Absent = 0."
      awk -F'\t' '$2 > 0 { print $1 " " $2 }' <<<"$counts" | LC_ALL=C sort
    } >"$af"
    echo "✓ G6: wrote $af ($(awk -F'\t' '{ s += $2 } END { print s + 0 }' <<<"$counts") total)"
    continue
  fi

  [[ -f "$af" ]] || { echo "✗ G6: $af is missing — run scripts/check-db-any.sh --update"; fail=1; continue; }

  out=$(awk -F'\t' 'NR==FNR { if ($0 != "") { split($0, a, " "); allow[a[1]] = a[2] }; next }
    { seen[$1] = 1; al = allow[$1] + 0
      if ($2 > al) print "✗ G6: " app "/" $1 " has " $2 " (allowance " al ") — you added an `any`; type it instead"
      else if ($2 < al) print "✗ G6: " app "/" $1 " has " $2 " (allowance " al ") — lower the allowance: scripts/check-db-any.sh --update" }
    END { for (p in allow) if (!(p in seen)) print "✗ G6: " app "/.db-any-allowance lists " p ", which is not a counted file — scripts/check-db-any.sh --update" }' \
    app="$app" <(echo "$cur") <(echo "$counts"))
  [[ -n "$out" ]] && { echo "$out"; fail=1; }

  if base_txt=$(git show "$BASE:$af" 2>/dev/null || git show "$BASE:${af/#SwimChapter/SwimSync}" 2>/dev/null); then
    up=$(awk 'NR==FNR { if ($0 != "") { split($0, a, " "); was[a[1]] = a[2] }; next }
              $0 != "" { split($0, a, " "); if (a[2] > was[a[1]] + 0) print "✗ G6: " af " raises " a[1] ": " (was[a[1]] + 0) " → " a[2] " (vs " base ") — the allowance only goes down" }' \
         af="$af" base="$BASE" <(allowance_of <<<"$base_txt") <(echo "$cur"))
    [[ -n "$up" ]] && { echo "$up"; fail=1; }
  fi

  total=$(awk -F'\t' '{ s += $2 } END { print s + 0 }' <<<"$counts")
  [[ -n "${G6_LIST:-}" ]] && awk -F'\t' '$2 > 0 { print "    " $2 "\t" $1 }' <<<"$counts" | sort -rn
  echo "  $app: $total \`any\`-family casts in $(awk -F'\t' '$2 > 0' <<<"$counts" | wc -l | tr -d ' ') files"
done

((fail)) && exit 1
((UPDATE)) || echo "✓ G6: every file at its allowance; no allowance raised; database.types imported as types only"
