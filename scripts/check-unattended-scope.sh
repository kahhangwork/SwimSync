#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
usage() { echo "usage: $0 [--staged | --paths (stdin: path, or STATUS<tab>path) | <base>]   default --staged" >&2; exit 2; }

pairs() { perl -0 -ne 'chomp; if (defined $s) { print "$s\t$_\n"; undef $s } else { $s = substr($_, 0, 1) }'; }

mode="${1:---staged}"
own=""
case "$mode" in
  --staged) rows="$(git -C "$ROOT" diff --cached --name-status --no-renames -z | pairs)" ;;
  --paths)  rows="$(awk -F'\t' 'NF == 0 { next } NF >= 2 { print substr($1, 1, 1) "\t" $2; next } { print "M\t" $0 }')" ;;
  -*)       usage ;;
  *)        git -C "$ROOT" rev-parse --verify --quiet "$mode^{commit}" >/dev/null || { echo "✗ unknown base: $mode" >&2; exit 2; }
            rows="$(git -C "$ROOT" diff --name-status --no-renames -z "$(git -C "$ROOT" merge-base "$mode" HEAD)" HEAD | pairs)" ;;
esac

[[ -s "$ROOT/scripts/lib/billing-paths.txt" && -s "$ROOT/features/INDEX.tsv" ]] || { echo "✗ billing-paths.txt or features/INDEX.tsv missing" >&2; exit 2; }

freeze="$(grep -vE '^\s*$' "$ROOT/scripts/lib/billing-paths.txt" | paste -sd'|' -)"
mapped="$(awk -F'\t' '$2 == "features/billing.md" { print $1 }' "$ROOT/features/INDEX.tsv" | sort -u | perl -ne '
  chomp; (my $g = $_) =~ s/([.()+?^\$|\[\]{}\\])/\\$1/g;
  $g =~ s/\*\*/\0/g; $g =~ s/\*/[^\/]*/g; $g =~ s/\0/.*/g;
  $g =~ s/^SwimChapter(?=App|Admin|Docs|\[)/Swim(Sync|Chapter)/;
  print "$g\$\n";
' | paste -sd'|' -)"
never='scripts/billing/|scripts/compare-billing\.sh$|supabase/|Swim(Sync|Chapter)(App|Admin)/lib/(paynow|packageCoverage|invoiceLabel|invoiceTag|payoutBreakdown|useCoachHasPayouts|creditNoteEmail|attendancePayload)[^/]*$|Swim(Sync|Chapter)App/features/family/|(.*/)?package(-lock)?\.json$|(HANDOVER|PRD|BACKLOG)\.md$|features/INDEX\.tsv$|(.*/)?(AGENTS(\.override)?\.md$|\.codex/|\.agents/)|\.claude/hooks/|\.claude/settings[^/]*\.json$|\.githooks/|\.github/|scripts/billing-freeze\.txt$|scripts/(overnight|run-change-drivers|drivers-for-change|driver-visits|claude-review|codex-review|db-reset)\.sh$|\.claude/skills/run-ui-playwright/drivers/(run-all-drivers\.sh|lib\.mjs|clockState\.mjs|driver-routes\.tsv|driver-visits\.tsv|driver-check-floors\.tsv|check-[^/]*)$'
export SCOPE_DENY="^(${freeze}|${mapped}|${never})"
export SCOPE_FENCE='^(scripts/(lib/|(check|test)-[^/]*$|[^/]*\.(tsv|txt)$)|tools/eslint/)'

start=""
[[ "$mode" == --paths ]] || start="$(git -C "$ROOT" merge-base HEAD refs/remotes/origin/main 2>/dev/null || true)"
if [[ -n "$start" ]]; then
  own="$(printf '%s\n' "$rows" | awk -F'\t' '$1 != "A" && $2 ~ ENVIRON["SCOPE_FENCE"] { print $2 }' | while IFS= read -r p; do
    [[ -n "$p" ]] || continue
    if listed="$(git -C "$ROOT" ls-tree --name-only "$start" -- "$p" 2>/dev/null)" && [[ -z "$listed" ]]; then printf '%s\n' "$p"; fi
  done)"
fi
export SCOPE_OWN="$own"

rc=0
verdicts="$(printf '%s\n' "$rows" | awk -F'\t' '
  BEGIN { k = split(ENVIRON["SCOPE_OWN"], o, "\n"); for (i = 1; i <= k; i++) if (o[i] != "") own[o[i]] = 1 }
  NF < 2 { next }
  { n++ }
  $2 ~ ENVIRON["SCOPE_DENY"] { print "R\t" $2 " (" $1 ")"; next }
  $2 ~ ENVIRON["SCOPE_FENCE"] { if ($1 == "A" || ($2 in own)) print "N\t" $2; else print "R\t" $2 " (" $1 ", an existing fence file)"; next }
  END { print "C\t" n + 0 }
')" || rc=$?
[[ $rc == 0 ]] || { echo "✗ unattended scope: the pattern failed to run, so nothing passes" >&2; exit 2; }

count="$(awk -F'\t' '$1 == "C" { print $2 }' <<<"$verdicts")"
refused="$(awk -F'\t' '$1 == "R" { print $2 }' <<<"$verdicts")"
added="$(awk -F'\t' '$1 == "N" { print $2 }' <<<"$verdicts")"
if [[ -n "$added" ]]; then
  echo "• new check or test file(s) — allowed, never wired in by the loop; the user wires them in:"
  sed 's/^/    /' <<<"$added"
fi
if [[ -z "$refused" ]]; then
  echo "✓ unattended scope: ${count:-0} file(s), none on a billing path, supabase/, a lockfile, a living doc or an existing fence"
  exit 0
fi
echo "✗ unattended scope: the overnight loop may not touch these (WORKFLOW_IMPROVEMENT_PLAN Unit 4, RISK 2):"
sed 's/^/    /' <<<"$refused"
echo "  Stop this item and log it as needing the user."
exit 1
