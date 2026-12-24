#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

MIN_DRIVERS=70

usage() {
  cat <<'USAGE'
Usage: check-driver-locators.sh            check every driver; any hit fails
Exit:  0 clean · 1 a risky locator · 2 the check itself is broken
USAGE
}

RULES=(force nth first-last press-index positional-alt page-select page-tr input-value colour-class button-detached px-size gone-name)

why() {
  case "$1" in
    force)        echo "click({ force: true }) lands on the stale screen above the one you meant — use pressByText() or locator.evaluate(e => e.click()) (§7.58)" ;;
    nth)          echo ".nth(...) picks by position; a new fixture row or a re-sort re-targets it — scope by the row's text: rowIn(), inRowOf(), inputHolding() (§7.101, §7.381)" ;;
    press-index)  echo "pressByText(page, label, N) presses the Nth match — scope it: tap(inRowOf(page, name, label)) or tap(getByRole(...)) (§7.98)" ;;
    positional-alt) echo ".all()[i], elementHandles, nth=, :nth-*/:first-child/:last-child and evaluateAll(...)[0] pick by position like .nth() — scope instead (§7.101)" ;;
    first-last)   echo ".first()/.last() picks whichever match comes first — scope to the row or section you mean: locator(\"tr\", { hasText }) (§7.75, §7.267)" ;;
    page-select)  echo "a page-wide \"select\" breaks the day a second dropdown renders — use fieldSelect(scope, \"<label>\") from lib.mjs (§7.244)" ;;
    page-tr)      echo "a page-wide row lookup matches the first table holding that text — scope it to its card or table first (§7.246)" ;;
    input-value)  echo "React does not keep the value attribute in step — locate the input by label and read .value (§7.397)" ;;
    colour-class) echo "a colour class goes blind after a restyle — give the element a role or a data- marker and select that (§7.375)" ;;
    px-size)      echo "a size pinned in px pins the viewport: the admin's root font-size shrinks below 1536px wide — read getComputedStyle(document.documentElement).fontSize in the same evaluate and assert in rem (§7.193)" ;;
    gone-name)    echo "\"this name is gone\" also passes when the screen shows a shorter name — read the full name on that screen first, then check that it went, or read another full name from the same text (tenant-suspension, 2026-12-24)" ;;
    button-detached) echo "a button found by its name reads as detached the moment it relabels (\"Suspend\" → \"Suspending…\") — wait for the response or the outcome instead (§7.240)" ;;
  esac
}

fixture_names() {
  perl -0777 -ne '
    while (/\x27([A-Z][\w.-]*(?: [A-Z0-9][\w.-]*)+)\x27|"(?:full_name|display_name)":\s*"([^"]+ [^"]+)"/g) { print(($1 // $2), "\n") }
  ' fixtures-*.sql ../../../../supabase/seed.sql | sort -u
}
NAMES="$(fixture_names)"
((${#NAMES} >= 1000)) || { echo "✗ check-driver-locators: read almost no names from the fixtures and the seed" >&2; exit 2; }

scan() {
  if [[ "$1" == gone-name ]]; then
    NAMES="$NAMES" perl -0777 -ne '
      my %fixture = map { $_ => 1 } split /\n/, $ENV{NAMES};
      my (%const, %word);
      while (/\bconst\s+(\w+)\s*=\s*(["\x27`])([^"\x27`\n]*)\2/g) { $const{$1} = $3; push @{$word{$3}}, $1 }
      my $src = $_;
      my $includes = qr/(!?)[\w.\[\]]+(?:\([\w.]*\))?\??\.includes\(\s*(?:"([^"\n]*)"|\x27([^\x27\n]*)\x27|(\w+))\s*\)/;
      my $regex = qr/(!?)\/((?:[^\/\\\n]|\\.)+)\/\w*\.test\(/;
      my $reader = qr/(?:getByText|getByRole|hasText|rowIn|inRowOf|childRow|showsLine|untilText|sheetText|waitForAny|openChildPage|cardSays|inOrder)\b[^;\n]*/;
      my $seen = sub {
        my ($name, $end) = @_;
        my $before = substr($src, 0, $end);
        while ($before =~ /$includes/g) { return 1 if !$1 && index($2 // $3 // $const{$4} // "", $name) >= 0 }
        while ($before =~ /$regex/g) { return 1 if !$1 && index($2, $name) >= 0 }
        my $ways = join "|", "[\"\x27\/]\Q$name\E[\"\x27\/]", map { "\\b$_\\b" } @{$word{$name} // []};
        return 1 if $before =~ /(?:$ways)[^;\n]*\]\.every\(\((\w+)\) => [^;\n]*\bincludes\(\1\)/;
        return $before =~ /$reader(?:$ways)/ ? 1 : 0;
      };
      my $control = sub {
        my ($var, $name, $at) = @_;
        return 0 unless $var =~ /^\w+$/;
        my $from = 0;
        my $all = $src;
        my $until = length $all;
        while ($all =~ /\b(?:const|let)\s+$var\s*=|(?<![\w.])$var\s*=(?![=>])/g) {
          if ($-[0] <= $at) { $from = $-[0] } else { $until = $-[0]; last }
        }
        my $same = substr($all, $from, $until - $from);
        my $full = sub { my $t = shift; grep { $_ ne $name && index($t, $_) >= 0 } keys %fixture };
        while ($same =~ /(?<![!\w.])$var\.includes\(\s*(?:"([^"\n]*)"|\x27([^\x27\n]*)\x27|(\w+))\s*\)/g) { return 1 if $full->($1 // $2 // $const{$3} // "") }
        while ($same =~ /(!?)\/((?:[^\/\\\n]|\\.)+)\/\w*\.test\($var\)/g) { return 1 if !$1 && $full->($2) }
        return 0;
      };
      my %hit;
      my $try = sub {
        my ($name, $at, $var) = @_;
        return unless $fixture{$name};
        return if $control->($var, $name, $at);
        my $rest = substr($src, $at) =~ /^([^\n]*)/ ? $1 : "";
        return if $rest =~ /\/\/\s*locator-ok:\s*\S/ || $seen->($name, $at);
        $hit{(substr($src, 0, $at) =~ tr/\n//) + 1} = 1;
      };
      while ($src =~ /$includes/g) { next unless $1; my ($at, $name) = ($-[0], $2 // $3 // $const{$4} // ""); $try->($name, $at, substr($src, $at) =~ /^!(\w+)\.includes/ ? $1 : "") }
      while ($src =~ /$regex/g) { next unless $1; my ($at, $end, $body) = ($-[0], $+[0], $2); my $var = substr($src, $end) =~ /^(\w+)\)/ ? $1 : ""; $try->($_, $at, $var) for split /\|/, $body }
      print "$_\n" for sort { $a <=> $b } keys %hit;
    '
    return
  fi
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
  if [[ "$1" == page-tr ]]; then
    perl -0777 -ne '
      while (/(?:\b(?:page|ap|p)|\.page|[a-z]Page)\s*\.locator\(\s*["\x27]tr["\x27]\s*,\s*\{\s*hasText[^\n]*/g) {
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
      : $r eq "nth"          ? /\.nth\(/
      : $r eq "press-index"  ? /pressByText\(\s*[\w.]+\s*,\s*(?:"(?:[^"\\]|\\.)*"|\x27(?:[^\x27\\]|\\.)*\x27|`[^`]*`|[\w.]+)\s*,\s*(?!0\s*[,)])[^\s{]/ && !/function pressByText/
      : $r eq "positional-alt" ? /\.all\(\)\)?\s*\[|\belementHandles\b|\bnth=\d|:nth-match|:first-child|:last-child|:nth-child|evaluateAll\(.*\[0\]/
      : $r eq "first-last"   ? /\.(?:first|last)\(\)/
      : $r eq "page-select"  ? /$recv\.(?:locator\(\s*["\x27]select["\x27]\s*\)(?!\.filter\()|selectOption\(\s*["\x27]select["\x27])/
      : $r eq "input-value"  ? /input\[value=/
      : $r eq "colour-class" ? /["\x27][^"\x27]*\.(?:text|bg|border)-[a-z]+-\d{2,3}/
      : die "unknown rule $r\n";
    print "$.\n" if $hit;
  '
}

selftest() {
  local rule probe NAMES=$'Probe Gone Kid\nProbe Keep Kid'
  local -a flag=(
    'gone-name|check("gone", !text.includes("Probe Gone Kid"));'
    'gone-name|check("gone", rows > 0 && !/Probe Gone Kid/.test(body));'
    'gone-name|check("gone", !/Probe Gone Kid|Probe Keep Kid/.test(body));'
    $'gone-name|const LEFT = "Probe Gone Kid";\ncheck("gone", !body.includes(LEFT));'
    $'gone-name|await box.fill("Probe Gone Kid");\ncheck("Probe Gone Kid has left", !body.includes("Probe Gone Kid"));'
    $'gone-name|const text = await read();\ncheck("kept", text.includes("Probe Keep Kid"));\n{ const text = await other();\ncheck("gone", !text.includes("Probe Gone Kid")); }'
    $'gone-name|const text = await read();\ncheck("kept is gone too", !text.includes("Probe Keep Kid"));\ncheck("gone", !text.includes("Probe Gone Kid"));'
    $'gone-name|check("one", !a.includes("Probe Gone Kid"));\ncheck("shorter", a.includes("Kid"));'
    $'gone-name|check("gone", !a.includes("Probe Gone Kid"));\ncheck("seen too late", b.includes("Probe Gone Kid"));'
    'force|await btn.click({ force: true });'
    'nth|await page.locator("select").nth(2).selectOption("x");'
    'nth|await pw.nth(n - 2).fill("password123");'
    'nth|for (let i = 0; i < n; i++) await tap(present.nth(i), "Present");'
    'press-index|await pressByText(page, "Present", 1);'
    'press-index|await pressByText(page, "Yes, that\u2019s it", i);'
    'press-index|await pressByText(out.page, label, n - 1, { optional: true });'
    'positional-alt|const b = (await page.getByText("Save").all())[1];'
    'positional-alt|const hs = await page.locator("tr").elementHandles();'
    'positional-alt|await page.locator("tr >> nth=2").click();'
    'positional-alt|await page.locator(":nth-match(button, 2)").click();'
    'positional-alt|await page.locator("li:first-child").click();'
    'positional-alt|await page.locator("li:last-child").click();'
    'positional-alt|await page.locator("li:nth-child(3)").click();'
    'positional-alt|const v = await inputs.evaluateAll((els) => els.map((e) => e.value))[0];'
    $'page-tr|const row = page\n  .locator(\n    "tr",\n    { hasText: "Ali" });'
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
    $'gone-name|check("there", before.includes("Probe Gone Kid"));\ncheck("gone", !after.includes("Probe Gone Kid"));'
    $'gone-name|const LEFT = "Probe Gone Kid";\nawait rowIn(table, LEFT);\ncheck("gone", !body.includes(LEFT));'
    $'gone-name|await page.getByText("Probe Gone Kid").waitFor();\ncheck("gone", !/Probe Gone Kid/.test(body));'
    $'gone-name|const text = await read();\ncheck("kept", text.includes("Probe Keep Kid"));\ncheck("gone", !text.includes("Probe Gone Kid"));'
    $'gone-name|const text = await read();\ncheck("both", !/Probe Gone Kid/.test(text));\ncheck("kept", /Probe Keep Kid/.test(text));'
    $'gone-name|check("there", before.includes("\\nProbe Gone Kid\\n1 lesson"));\ncheck("gone", !after.includes("Probe Gone Kid"));'
    $'gone-name|await settles(page, () => ["Probe Gone Kid", "x"].every((s) => document.body.innerText.includes(s)));\ncheck("gone", !after.includes("Probe Gone Kid"));'
    'gone-name|check("no error", !text.includes("Could Not Save"));'
    'gone-name|check("no notice", !text.includes("Waiting"));'
    'force|await btn.click();'
    'nth|await page.locator("select").nth(2); // locator-ok: the second of two fixed password boxes'
    'nth|await tap(inRowOf(page, "Ann", "Present"), "Ann Present");'
    'press-index|await pressByText(page, "Present");'
    'press-index|await pressByText(page, "Present", 0);'
    'press-index|await pressByText(page, "Yes, that\u2019s my child");'
    'press-index|await pressByText(page, "Cancel", 0, { optional: true });'
    'press-index|export async function pressByText(page, label, index = 0, { includeHidden = false } = {}) {'
    'positional-alt|const sql = `SELECT x FROM t WHERE period_month=\x272026-06\x27`;'
    'positional-alt|await (await rowIn(page.locator("table"), "Bob")).click();'
    'positional-alt|const n = await inputs.evaluateAll((els, v) => els.filter((e) => e.value === v).length, value);'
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

selftest

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  "") ;;
  *) usage >&2; exit 2 ;;
esac

shopt -s nullglob
drivers=(verify-*.mjs)
((${#drivers[@]} >= MIN_DRIVERS)) || { echo "✗ check-driver-locators: scanned ${#drivers[@]} verify-*.mjs, expected at least $MIN_DRIVERS — run from the drivers folder" >&2; exit 2; }

bad=0
while IFS=$'\t' read -r rule f n; do
  [[ -z "$rule" ]] && continue
  lines="$(scan "$rule" <"$f" | paste -sd, -)"
  echo "✗ $f: $n $rule locator(s), lines $lines — $(why "$rule")"
  bad=1
done <<<"$(current)"

((bad)) && exit 1
echo "✓ no risky locators (${#RULES[@]} rules, ${#drivers[@]} drivers scanned)"
