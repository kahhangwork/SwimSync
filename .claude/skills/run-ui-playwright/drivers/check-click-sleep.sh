#!/usr/bin/env bash
# check-click-sleep — no UI driver clicks and then sleeps a fixed ≥2 s for the outcome (§7.228).
#
# WHY THIS IS A CI GUARD AND NOT A NOTE. A fixed sleep after an action that
# round-trips an API route turns a slower machine into a fake PRODUCT failure:
# the cold route outlasts the sleep, the next `goto` aborts the request, and the
# write never lands. §7.228 was written 2026-08-30 and bit again on 2026-11-24
# (`verify-admins`, nightly 45325262634) with 28 such sites still in the drivers.
# The note did not stop it; a failing build does.
#
# THE RULE. A `.click(…);` followed by `await <page>.waitForTimeout(N)` with
# N ≥ 2000 is refused (only blank or `//` comment lines may sit between them).
# Wait for the OUTCOME instead — lib.mjs `untilText` / `settles` (the page) or
# `pollUntil` (the database): ≤30 s, never throwing, so the check below reports
# what it saw.
# Don't raise timeouts in lib.mjs to compensate (§7.108).
# A deliberate sleep (an outcome with nothing to see) keeps it if the sleep line
# says why:  `// sleep-ok: <why>`
#
# BLIND SPOTS — a text scan: a duration held in a variable/constant is not seen;
# the press helpers (`tap`, `pressByText`, `pressByTextMatch`, `pressClassButton`) count as clicks; a sleep
# below 2 s is allowed (settling a render, not waiting on a server).
#
# Usage:  .claude/skills/run-ui-playwright/drivers/check-click-sleep.sh          # every *.mjs here
#         .claude/skills/run-ui-playwright/drivers/check-click-sleep.sh FILE...  # just these
# Exit:   0 clean · 1 a click-then-sleep · 2 the check itself is broken.

set -euo pipefail
cd "$(dirname "$0")"

# scan — read one file on stdin, print "<lineno>\t<ms>" for each offending sleep.
# The self-test below drives this same function, so it tests the matcher CI runs.
scan() {
  perl -0777 -ne '
    while (/(?:\.click\(|\btap\(|\bpressByText\(|\bpressByTextMatch\(|\bpressClassButton\()[^;]*\);(?:[ \t]*(?:\/\/[^\n]*)?\n)*[ \t]*await [A-Za-z_][A-Za-z0-9_]*\.waitForTimeout\(([0-9_]+)\)[^\n]*/g) {
      my ($ms, $whole, $end) = ($1, $&, $+[0]);
      $ms =~ tr/_//d;
      next if $ms < 2000;
      my ($sleep_line) = $whole =~ /([^\n]*)\z/;
      next if $sleep_line =~ /\/\/\s*sleep-ok:\s*\S/;
      my $ln = (substr($_, 0, $end) =~ tr/\n//) + 1;
      print "$ln\t$ms\n";
    }
  '
}

# Self-test on every run: a guard that cannot see its own target is not one.
# Probes are fed to scan() directly; none of them lives in a scanned *.mjs.
MUST_FLAG=(
  $'await page.getByText("Save").click();\nawait page.waitForTimeout(2500);'
  $'await btn.click({ force: true });\n  await ap.waitForTimeout(3000);'
  $'await x.click(); await page.waitForTimeout(2000);'
  $'await x.click();\n\n  // wait for it\n  await coach.waitForTimeout(8_000);'
  $'await x.click();\nawait page.waitForTimeout(4000); // sleep-ok:'
  $'await tap(page, "Save");\nawait page.waitForTimeout(2500);'
  $'await pressByText(page, "Classes");\n  await page.waitForTimeout(3000);'
  $'await pressByTextMatch(page, /Mark/);\nawait page.waitForTimeout(2000);'
  $'await pressClassButton(page, "Mark Attendance");\nawait page.waitForTimeout(4000);'
)
MUST_PASS=(
  $'await x.click();\nawait page.waitForTimeout(1500);'
  $'await x.click();\nawait page.waitForTimeout(3000); // sleep-ok: the write has no visible outcome'
  $'await x.click();\nawait waitForOutcome();\nawait page.waitForTimeout(3000);'
  $'await page.goto(url);\nawait page.waitForTimeout(3000);'
  $'// await x.click();\nconst y = 1;\nawait page.waitForTimeout(3000);'
  $'await tap(page, "Save");\nawait untilText(page, "Saved");\nawait page.waitForTimeout(3000);'
  $'const untapped = 1;\nawait page.waitForTimeout(3000);'
)
for probe in "${MUST_FLAG[@]}"; do
  [[ -n "$(scan <<<"$probe")" ]] \
    || { echo "✗ check-click-sleep self-test: missed $(printf %q "$probe")" >&2; exit 2; }
done
for probe in "${MUST_PASS[@]}"; do
  if [[ -n "$(scan <<<"$probe")" ]]; then
    echo "✗ check-click-sleep self-test: flagged safe $(printf %q "$probe")" >&2; exit 2
  fi
done

if (($# > 0)); then FILES=("$@"); else FILES=(./*.mjs); fi
((${#FILES[@]} > 0)) && [[ -f "${FILES[0]}" ]] || { echo "✗ check-click-sleep: no *.mjs files found" >&2; exit 2; }

bad=0
for f in "${FILES[@]}"; do
  [[ -f "$f" ]] || { echo "✗ check-click-sleep: no such file $f" >&2; exit 2; }
  hits="$(scan <"$f")"
  [[ -z "$hits" ]] && continue
  bad=$((bad + $(wc -l <<<"$hits")))
  while IFS=$'\t' read -r n ms; do
    echo "✗ ${f#./}:$n: clicks, then sleeps ${ms} ms for the outcome (§7.228)"
  done <<<"$hits"
done

if ((bad)); then
  cat >&2 <<'MSG'

A fixed sleep after a click turns a slow runner into a fake product failure
(§7.228). Wait for the OUTCOME instead — lib.mjs has three, none of which throw:
  await untilText(page, "Saved");                       // the page says so
  await settles(page, () => /* DOM predicate */ true);  // any page condition
  await pollUntil(() => sql(`SELECT …`) === "t");       // the write is in the DB
If there is genuinely nothing to see, mark the sleep line:  // sleep-ok: <why>
MSG
  echo "✗ $bad click-then-sleep site(s)"
  exit 1
fi
echo "✓ no click-then-sleep (≥2 s) in ${#FILES[@]} driver files"
