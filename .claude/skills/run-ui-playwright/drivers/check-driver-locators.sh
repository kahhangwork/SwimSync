#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

BASELINE=driver-locator-baseline.tsv

usage() {
  cat <<'USAGE'
Usage: check-driver-locators.sh            check every driver against the baseline
       check-driver-locators.sh --write    rewrite the baseline (refuses to raise any count)
Exit:  0 clean · 1 a new risky locator · 2 the check itself is broken
USAGE
}

RULES=(force nth first-last page-select page-tr input-value colour-class button-detached px-size)

why() {
  case "$1" in
    force)        echo "click({ force: true }) lands on the stale screen above the one you meant — use pressByText() or locator.evaluate(e => e.click()) (§7.58)" ;;
    nth)          echo ".nth(N) picks by position; a new fixture row or a re-sort re-targets it — filter by the row's text and assert count === 1 (§7.101, §7.381)" ;;
    first-last)   echo ".first()/.last() picks whichever match comes first — scope to the row or section you mean: locator(\"tr\", { hasText }) (§7.75, §7.267)" ;;
    page-select)  echo "a page-wide \"select\" breaks the day a second dropdown renders — use fieldSelect(scope, \"<label>\") from lib.mjs (§7.244)" ;;
    page-tr)      echo "a page-wide row lookup matches the first table holding that text — scope it to its card or table first (§7.246)" ;;
    input-value)  echo "React does not keep the value attribute in step — locate the input by label and read .value (§7.397)" ;;
    colour-class) echo "a colour class goes blind after a restyle — give the element a role or a data- marker and select that (§7.375)" ;;
    px-size)      echo "a size pinned in px pins the viewport: the admin's root font-size shrinks below 1536px wide — read getComputedStyle(document.documentElement).fontSize in the same evaluate and assert in rem (§7.193)" ;;
    button-detached) echo "a button found by its name reads as detached the moment it relabels (\"Suspend\" → \"Suspending…\") — wait for the response or the outcome instead (§7.240)" ;;
  esac
}

scan() {
  if [[ "$1" == px-size ]]; then
    perl -0777 -ne '
      exit if /fontSize/ || !/getBoundingClientRect|boundingBox\(/ || !/loginAdmin\(/;
      while (/\.(?:w|h|width|height)\s*(?:===?|!==?|<=?|>=?)\s*\d{2,}[^\n]*/g) {
        my ($end, $line) = ($+[0], $&);
        next if $line =~ /\/\/\s*locator-ok:\s*\S/;
        print((substr($_, 0, $end) =~ tr/\n//) + 1, "\n");
      }
    '
    return
  fi
  if [[ "$1" == button-detached ]]; then
    perl -0777 -ne '
      while (/getByRole\(\s*["\x27]button["\x27][^;]*?\.waitFor\(\s*\{\s*state:\s*["\x27]detached["\x27][^\n]*/g) {
        my ($end, $line) = ($+[0], $&);
        next if $line =~ /\/\/\s*locator-ok:\s*\S/;
        print((substr($_, 0, $end) =~ tr/\n//) + 1, "\n");
      }
    '
    return
  fi
  RULE="$1" perl -ne '
    next if /^\s*\/\//;
    next if /\/\/\s*locator-ok:\s*\S/;
    my $r = $ENV{RULE};
    my $recv = q{(?:\b(?:page|ap|p)|\.page|[a-z]Page)};
    my $hit =
        $r eq "force"        ? /force:\s*true/
      : $r eq "nth"          ? /\.nth\(\s*\d/
      : $r eq "first-last"   ? /\.(?:first|last)\(\)/
      : $r eq "page-select"  ? /$recv\.(?:locator\(\s*["\x27]select["\x27]\s*\)(?!\.filter\()|selectOption\(\s*["\x27]select["\x27])/
      : $r eq "page-tr"      ? /$recv\.locator\(\s*["\x27]tr["\x27]\s*,\s*\{\s*hasText/
      : $r eq "input-value"  ? /input\[value=/
      : $r eq "colour-class" ? /["\x27][^"\x27]*\.(?:text|bg|border)-[a-z]+-\d{2,3}/
      : die "unknown rule $r\n";
    print "$.\n" if $hit;
  '
}

selftest() {
  local rule probe
  local -a flag=(
    'force|await btn.click({ force: true });'
    'nth|await page.locator("select").nth(2).selectOption("x");'
    'first-last|await page.getByText("Extra lesson").first().click();'
    'first-last|await page.getByText("DONE").last().click();'
    'page-select|await page.selectOption("select", { label: x });'
    'page-select|const s = ap.locator("select");'
    'page-select|const s = admin.page.locator("select");'
    'page-tr|const row = page.locator("tr", { hasText: "Ali" });'
    'input-value|page.locator(`input[value="${x}"]`)'
    'colour-class|page.locator("p.text-red-600")'
    $'px-size|await loginAdmin(page);\nconst t = btn.getBoundingClientRect();\ncheck("full size", b.track.w === 44 && b.track.h === 24);'
    $'button-detached|await btn.click();\nawait page.getByRole("button", { name: "Suspend" }).waitFor({ state: "detached" });'
    $'button-detached|const gone = await row.getByRole("button", { name: "Extend" })\n    .waitFor({ state: "detached", timeout: 8000 });'
  )
  local -a pass=(
    'force|await btn.click();'
    'nth|await page.locator("select").nth(2); // locator-ok: the second of two fixed password boxes'
    'nth|// page.locator("select").nth(2) was the bug'
    'first-last|await row.getByText("Extra lesson").click();'
    'page-select|await modal.locator("select").selectOption("x");'
    'page-select|await fieldSelect(page, "Day").selectOption("x");'
    'page-select|const s = page.locator("select").filter({ hasText: "Choose a location" });'
    'page-tr|const row = card.locator("tr", { hasText: "Ali" });'
    'input-value|await page.getByLabel("Name").inputValue();'
    'colour-class|page.locator("[role=alert]")'
    $'px-size|await loginAdmin(page);\nconst t = btn.getBoundingClientRect();\nconst rem = parseFloat(getComputedStyle(document.documentElement).fontSize);\ncheck("full", b.track.w === 44);'
    $'px-size|const r = e.getBoundingClientRect();\nreturn r.width > 0 && r.height > 0;'
    $'px-size|await loginExpo(page, email);\nconst r = e.getBoundingClientRect();\ncheck("chip", r.h < 60);'
    'button-detached|await modal.waitFor({ state: "detached" });'
    $'button-detached|await page.getByRole("button", { name: "Go" }).click();\nawait row.waitFor({ state: "detached" });'
    $'button-detached|await row.getByRole("button", { name: "Extend" })\n    .waitFor({ state: "detached" }); // locator-ok: Extend leaves with its row, never relabels'
  )
  for p in "${flag[@]}"; do
    rule="${p%%|*}"; probe="${p#*|}"
    [[ -n "$(scan "$rule" <<<"$probe")" ]] || { echo "✗ check-driver-locators self-test: $rule missed: $probe" >&2; exit 2; }
  done
  for p in "${pass[@]}"; do
    rule="${p%%|*}"; probe="${p#*|}"
    [[ -z "$(scan "$rule" <<<"$probe")" ]] || { echo "✗ check-driver-locators self-test: $rule flagged safe: $probe" >&2; exit 2; }
  done
}

count() {
  local rule="$1" f="$2"
  local -a hits=()
  local n
  while IFS= read -r n; do [[ -n "$n" ]] && hits+=("$n"); done < <(scan "$rule" <"$f")
  [[ "$rule" == force && "$f" == lib.mjs ]] && { echo 0; return; }
  echo "${#hits[@]}"
}

current() {
  local f rule n
  for f in lib.mjs _TEMPLATE.mjs example-*.mjs verify-*.mjs; do
    [[ -f "$f" ]] || continue
    for rule in "${RULES[@]}"; do
      n="$(count "$rule" "$f")"
      ((n > 0)) && printf '%s\t%s\t%s\n' "$rule" "$f" "$n"
    done
  done
  return 0
}

baseline_of() {
  awk -F'\t' -v r="$1" -v f="$2" '$1==r && $2==f {print $3; found=1} END {if (!found) print 0}' "$BASELINE"
}

selftest

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  --write)
    now="$(current)"
    if [[ -f "$BASELINE" ]]; then
      raised=0
      while IFS=$'\t' read -r rule f n; do
        [[ -z "$rule" ]] && continue
        b="$(baseline_of "$rule" "$f")"
        if ((n > b)); then echo "✗ $f: $rule would rise $b → $n — fix the new site instead" >&2; raised=1; fi
      done <<<"$now"
      ((raised)) && exit 1
    fi
    printf '%s\n' "$now" >"$BASELINE"
    echo "✓ wrote $BASELINE ($(grep -c . "$BASELINE") rows)"
    exit 0 ;;
  "") ;;
  *) usage >&2; exit 2 ;;
esac

[[ -f "$BASELINE" ]] || { echo "✗ check-driver-locators: $BASELINE is missing" >&2; exit 2; }

bad=0; shrunk=0
now="$(current)"
while IFS=$'\t' read -r rule f n; do
  [[ -z "$rule" ]] && continue
  b="$(baseline_of "$rule" "$f")"
  if ((n > b)); then
    lines="$(scan "$rule" <"$f" | paste -sd, -)"
    echo "✗ $f: $((n - b)) new $rule locator(s), lines $lines — $(why "$rule")"
    bad=1
  fi
done <<<"$now"
while IFS=$'\t' read -r rule f b; do
  [[ -z "$rule" ]] && continue
  n="$(awk -F'\t' -v r="$rule" -v f="$f" '$1==r && $2==f {print $3; found=1} END {if (!found) print 0}' <<<"$now")"
  ((n < b)) && { echo "✗ $f: $rule fell $b → $n — run check-driver-locators.sh --write to lock the gain in"; shrunk=1; }
done <"$BASELINE"

if ((bad)); then
  echo "A deliberate exception keeps its line with a reason:  // locator-ok: <why>" >&2
  exit 1
fi
((shrunk)) && exit 1
echo "✓ no new risky locators (${#RULES[@]} rules, baseline $(grep -c . "$BASELINE") rows)"
