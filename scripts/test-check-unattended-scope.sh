#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
C="${CHECK:-$ROOT/scripts/check-unattended-scope.sh}"
pass=0; fail=0
t() {
  local got r
  printf '%s\n' "$1" | bash "$C" --paths >/dev/null 2>&1; r=$?
  if [[ $r == 0 ]]; then got=allow; elif [[ $r == 1 ]]; then got=REFUSE; else got="ERR$r"; fi
  if [[ "$got" == "$2" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL %-70s want %s got %s\n' "$1" "$2" "$got"; fi
}

t 'SwimChapterAdmin/app/(admin)/wages/page.tsx' REFUSE
t 'SwimChapterAdmin/app/(admin)/accounting/page.tsx' REFUSE
for now in 'SwimChapterAdmin/app/api/delete-admin/route.ts' 'SwimChapterAdmin/lib/money.ts' 'SwimChapterApp/features/family/index.tsx' 'SwimChapterApp/lib/paynowText.ts'; do
  t "$now" REFUSE
  t "${now/Chapter/Sync}" REFUSE
done
t 'SwimChapterAdmin/app/(admin)/invoices/page.tsx' REFUSE
t 'SwimChapterAdmin/app/(admin)/holidays/page.tsx' REFUSE
t 'SwimChapterAdmin/app/(admin)/classes/page.tsx' REFUSE
t 'SwimChapterAdmin/app/(admin)/dashboard/dao/coverage.ts' REFUSE
t 'SwimChapterAdmin/components/BillingRoutes.tsx' REFUSE
t 'SwimChapterAdmin/components/LessonReview.tsx' REFUSE
t 'SwimChapterAdmin/lib/lessonReview.ts' REFUSE
t 'SwimChapterAdmin/lib/holidayClasses.ts' REFUSE
t 'SwimChapterAdmin/lib/classPrice.rpc.ts' REFUSE
t 'SwimChapterAdmin/app/api/generate-invoices/route.ts' REFUSE
t 'SwimChapterApp/features/coach-settings/ui/MyPay.tsx' REFUSE
t 'SwimChapterApp/features/public-invoice/index.tsx' REFUSE
t 'SwimChapterApp/features/public-package/index.tsx' REFUSE
t 'SwimChapterApp/lib/markableFloor.ts' REFUSE
t 'SwimChapterAdmin/lib/billingMonths.ts' REFUSE
t 'SwimChapterApp/lib/paynow.ts' REFUSE
t 'SwimChapterApp/features/family/domain/usePay.ts' REFUSE
t 'SwimChapterApp/lib/packageCoverage.ts' REFUSE
t 'SwimChapterApp/lib/payoutBreakdown.ts' REFUSE
t 'supabase/migrations/20270101000000_probe.sql' REFUSE
t 'supabase/tests/probe.test.sql' REFUSE
t 'supabase/seed.sql' REFUSE
t 'SwimChapterAdmin/package-lock.json' REFUSE
t 'tools/eslint/package-lock.json' REFUSE
t 'HANDOVER.md' REFUSE
t 'PRD.md' REFUSE
t 'BACKLOG.md' REFUSE
t '.claude/hooks/block-unattended.sh' REFUSE
t '.claude/settings.json' REFUSE
t '.githooks/pre-commit' REFUSE
t '.github/workflows/ci.yml' REFUSE
t 'scripts/lib/billing-paths.txt' REFUSE
t 'scripts/check-unattended-scope.sh' REFUSE
t 'scripts/billing-freeze.txt' REFUSE
t 'scripts/billing/gate.py' REFUSE
t 'scripts/billing/report.py' REFUSE
t 'scripts/compare-billing.sh' REFUSE
t 'scripts/lib/overnight-prompt.md' REFUSE
t 'scripts/run-change-drivers.sh' REFUSE
t 'scripts/codex-review.sh' REFUSE
t 'scripts/claude-review.sh' REFUSE
t '.codex/hooks.json' REFUSE
t '.agents/skills/deploy' REFUSE
t 'AGENTS.md' REFUSE
t 'AGENTS.override.md' REFUSE
t 'SwimChapterApp/AGENTS.md' REFUSE
t 'SwimChapterApp/.agents/skills/demo/SKILL.md' REFUSE
t 'SwimChapterAdmin/.codex/hooks.json' REFUSE
t 'features/INDEX.tsv' REFUSE
t $'SwimChapterAdmin/app/(admin)/students/page.tsx\nSwimChapterAdmin/app/(admin)/wages/page.tsx' REFUSE

t 'SwimChapterAdmin/app/(admin)/students/page.tsx' allow
t 'SwimChapterAdmin/app/(admin)/locations/page.tsx' allow
t 'SwimChapterApp/features/coach-classes/index.tsx' allow
t 'SwimChapterAdmin/lib/adminNavLabels.ts' allow
t 'scripts/check-lint.sh' REFUSE
t 'scripts/lib/drivers-for-change.mjs' REFUSE
t 'scripts/lib/driver-visits.mjs' REFUSE
t 'scripts/driver-visits.sh' REFUSE
t '.claude/skills/run-ui-playwright/drivers/driver-visits.tsv' REFUSE
t 'scripts/lib/bundle-proof.mjs' REFUSE
t '.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh' REFUSE
t '.claude/skills/run-ui-playwright/drivers/lib.mjs' REFUSE
t 'scripts/watch-deploy.sh' allow
t 'scripts/lint-baseline.tsv' REFUSE
t 'scripts/test-trap-baseline.tsv' REFUSE
t 'scripts/comment-markers.txt' REFUSE
t 'tools/eslint/plugin.mjs' REFUSE
t 'tools/eslint/eslint.config.mjs' REFUSE
t $'A\ttools/eslint/subtitle-literal.mjs' allow
t $'A\ttools/eslint/subtitle-literal.test.mjs' allow
t $'A\tscripts/check-red-proof.sh' allow
t $'A\tscripts/test-check-red-proof.sh' allow
t $'A\tscripts/lib/red-proof.mjs' allow
t $'M\tscripts/check-lint.sh' REFUSE
t $'D\tscripts/check-lint.sh' REFUSE
t $'M\tscripts/lib/billing-paths.txt' REFUSE
t $'A\t.claude/hooks/new-hook.sh' REFUSE
t $'A\t.githooks/post-commit' REFUSE
t $'A\t.github/workflows/new.yml' REFUSE
t $'A\t.claude/skills/run-ui-playwright/drivers/check-new.sh' REFUSE
t $'A\tSwimChapterAdmin/app/(admin)/wages/new.tsx' REFUSE
t $'A\tsupabase/migrations/20270101000000_x.sql' REFUSE
t $'A\tscripts/check-red-proof.sh\nM\tscripts/check-lint.sh' REFUSE
t '.claude/skills/run-ui-playwright/drivers/verify-app-auth.mjs' allow
t 'docs/TESTING.md' allow
t 'SwimChapterAdmin/package.json' REFUSE
t '' allow

S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
mkdir -p "$S/scripts/lib" "$S/features" "$S/supabase/tests" "$S/docs"
cp "$C" "$S/scripts/check-unattended-scope.sh"
cp "$ROOT/scripts/lib/billing-paths.txt" "$S/scripts/lib/"
cp "$ROOT/features/INDEX.tsv" "$S/features/"
git -C "$S" init -q
touch "$S/docs/note.md" "$S/supabase/tests/café.test.sql"
staged() {
  local got r
  git -C "$S" reset -q
  git -C "$S" add -- "$1"
  if [[ -z "$(git -C "$S" diff --cached --name-only -- "$1")" ]]; then fail=$((fail+1)); echo "FAIL --staged $1: nothing was staged, so the case proves nothing"; return; fi
  bash "$S/scripts/check-unattended-scope.sh" --staged >/dev/null 2>&1; r=$?
  if [[ $r == 0 ]]; then got=allow; elif [[ $r == 1 ]]; then got=REFUSE; else got="ERR$r"; fi
  if [[ "$got" == "$2" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL --staged %-50s want %s got %s\n' "$1" "$2" "$got"; fi
}
staged docs/note.md allow
staged supabase/tests/café.test.sql REFUSE
git -C "$S" reset -q
git -C "$S" add -A && git -C "$S" -c user.email=t@t -c user.name=t commit -qm base
touch "$S/scripts/check-new-thing.sh"
staged scripts/check-new-thing.sh allow
echo x >>"$S/scripts/check-unattended-scope.sh"
staged scripts/check-unattended-scope.sh REFUSE
git -C "$S" checkout -q -- scripts/check-unattended-scope.sh
staged scripts/check-new-thing.sh allow
echo 'exit 1' >"$S/scripts/check-new-thing.sh"
git -C "$S" add -- scripts/check-new-thing.sh && git -C "$S" -c user.email=t@t -c user.name=t commit -qm "new check"
echo 'exit 2' >"$S/scripts/check-new-thing.sh"
staged scripts/check-new-thing.sh REFUSE
git -C "$S" update-ref refs/remotes/origin/main HEAD~1
staged scripts/check-new-thing.sh allow
echo x >>"$S/scripts/check-unattended-scope.sh"
staged scripts/check-unattended-scope.sh REFUSE
git -C "$S" checkout -q -- scripts/check-unattended-scope.sh
rm "$S/scripts/check-new-thing.sh"
staged scripts/check-new-thing.sh allow
git -C "$S" reset -q && git -C "$S" checkout -q -- scripts/check-new-thing.sh
git -C "$S" switch -qc moved HEAD~1 2>/dev/null
git -C "$S" rm -qf scripts/check-unattended-scope.sh && git -C "$S" -c user.email=t@t -c user.name=t commit -qm "upstream drops a check"
git -C "$S" update-ref refs/remotes/origin/main HEAD
git -C "$S" switch -qf -
if [[ -z "$(git -C "$S" ls-tree --name-only refs/remotes/origin/main -- scripts/check-unattended-scope.sh)" && -f "$S/scripts/check-unattended-scope.sh" ]]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL precondition: origin/main must have dropped the check while the branch keeps it"; fi
echo x >>"$S/scripts/check-unattended-scope.sh"
staged scripts/check-unattended-scope.sh REFUSE

echo "check-unattended-scope: $pass passed, $fail failed"
((fail == 0))
