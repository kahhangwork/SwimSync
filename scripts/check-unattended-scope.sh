#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
usage() { echo "usage: $0 [--staged | --paths (stdin) | <base>]   default --staged" >&2; exit 2; }

mode="${1:---staged}"
case "$mode" in
  --staged) files="$(git -C "$ROOT" diff --cached --name-only --no-renames -z | tr '\0' '\n')" ;;
  --paths)  files="$(cat)" ;;
  -*)       usage ;;
  *)        git -C "$ROOT" rev-parse --verify --quiet "$mode^{commit}" >/dev/null || { echo "✗ unknown base: $mode" >&2; exit 2; }
            files="$(git -C "$ROOT" diff --name-only --no-renames -z "$(git -C "$ROOT" merge-base "$mode" HEAD)" HEAD | tr '\0' '\n')" ;;
esac

[[ -s "$ROOT/scripts/lib/billing-paths.txt" && -s "$ROOT/features/INDEX.tsv" ]] || { echo "✗ billing-paths.txt or features/INDEX.tsv missing" >&2; exit 2; }

freeze="$(grep -vE '^\s*$' "$ROOT/scripts/lib/billing-paths.txt" | paste -sd'|' -)"
mapped="$(awk -F'\t' '$2 == "features/billing.md" { print $1 }' "$ROOT/features/INDEX.tsv" | sort -u | perl -ne '
  chomp; (my $g = $_) =~ s/([.()+?^\$|\[\]{}\\])/\\$1/g;
  $g =~ s/\*\*/\0/g; $g =~ s/\*/[^\/]*/g; $g =~ s/\0/.*/g;
  print "$g\$\n";
' | paste -sd'|' -)"
fixed='supabase/|Swim(SyncApp|SyncAdmin)/lib/(paynow|packageCoverage|invoiceLabel|invoiceTag|payoutBreakdown|useCoachHasPayouts|creditNoteEmail|attendancePayload)[^/]*$|SwimSyncApp/features/paynow/|(.*/)?package(-lock)?\.json$|(HANDOVER|PRD|BACKLOG)\.md$|features/INDEX\.tsv$|\.claude/hooks/|\.claude/settings[^/]*\.json$|\.githooks/|\.github/|scripts/lib/billing-paths\.txt$|scripts/billing-freeze\.txt$|scripts/lib/|scripts/(check|test)-[^/]*$|scripts/(overnight|run-change-drivers|drivers-for-change|codex-review|db-reset)\.sh$|\.claude/skills/run-ui-playwright/drivers/(run-all-drivers\.sh|lib\.mjs|clockState\.mjs|driver-routes\.tsv|driver-check-floors\.tsv|check-[^/]*)$'
RX="^(${freeze}|${mapped}|${fixed})"

rc=0
hits="$(printf '%s\n' "$files" | grep -E -- "$RX")" || rc=$?
[[ $rc == 0 || $rc == 1 ]] || { echo "✗ unattended scope: the pattern failed to run, so nothing passes" >&2; exit 2; }
if [[ -z "$hits" ]]; then
  echo "✓ unattended scope: $(printf '%s\n' "$files" | grep -c . || true) file(s), none on a billing path, supabase/, a lockfile, a living doc or a fence"
  exit 0
fi
echo "✗ unattended scope: the overnight loop may not touch these (WORKFLOW_IMPROVEMENT_PLAN Unit 4, RISK 2):"
sed 's/^/    /' <<<"$hits"
echo "  Stop this item and log it as needing the user."
exit 1
