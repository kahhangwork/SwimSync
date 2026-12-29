#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
unset GIT_DIR GIT_WORK_TREE GIT_INDEX_FILE GIT_COMMON_DIR
cd "$S"
git init -q
git config user.name "Freeze test"
git config user.email "freeze@localhost"
git config commit.gpgSign false
git config core.hooksPath /dev/null
git config diff.renames true
git commit -qm base --allow-empty
mkdir -p scripts/lib
cp "$ROOT/scripts/check-billing-freeze.sh" scripts/
list=scripts/lib/billing-paths.txt
marker=scripts/billing-freeze.txt
cp "$ROOT/$list" "$list"
[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "Singapore timezone unavailable" >&2; exit 2; }
TZ=Asia/Singapore date +%F >"$marker"

pass=0 fail=0
expect() {
  local want="$1" label="$2" path="${3:-}" rc=0 out
  out="$(bash scripts/check-billing-freeze.sh 2>&1)" || rc=$?
  if [[ "$rc" == "$want" && "$out" == *"$path"* ]]; then
    pass=$((pass+1))
  else
    printf 'FAIL %s: expected %s %s, got %s %s\n' "$label" "$want" "$path" "$rc" "$out"
    fail=$((fail+1))
  fi
}

commit_change() {
  FREEZE_BASE="$(git rev-parse HEAD)"
  export FREEZE_BASE
  git add -- "$@"
  git commit -qm change
  if [[ -z "$(git diff --name-only --no-renames "$FREEZE_BASE" HEAD -- "$1")" ]]; then
    echo "Missing fixture change: $1" >&2
    exit 2
  fi
}

while IFS= read -r file; do
  mkdir -p "$(dirname "$file")"
  echo fixture >"$file"
  commit_change "$file"
  expect 1 freeze "$file"
done <<'PATHS'
SwimSyncAdmin/app/api/generate-invoices/route.ts
SwimSyncAdmin/app/api/resend-invoice-email/route.ts
SwimSyncAdmin/app/(admin)/holidays/dao/holidays.repo.ts
SwimSyncAdmin/app/(admin)/classes/page.tsx
SwimSyncAdmin/app/(admin)/dashboard/dao/coverage.ts
SwimSyncAdmin/app/(admin)/dashboard/ui/CoverageFollowup.tsx
SwimSyncAdmin/app/(admin)/dashboard/page.tsx
SwimSyncAdmin/app/(admin)/layout.tsx
SwimSyncAdmin/components/BillingRoutes.tsx
SwimSyncAdmin/components/LessonReview.tsx
SwimSyncAdmin/lib/lessonReview.ts
SwimSyncAdmin/lib/holidayClasses.ts
SwimSyncAdmin/lib/lessonAttribution.ts
SwimSyncAdmin/lib/attendanceLabels.ts
SwimSyncAdmin/lib/classCoverage.ts
SwimSyncAdmin/lib/unmarkedLessonCount.ts
SwimSyncAdmin/lib/packageNames.ts
SwimSyncAdmin/lib/paymentTag.rpc.ts
SwimSyncAdmin/lib/classPrice.rpc.ts
SwimSyncAdmin/lib/classPrice.ts
SwimSyncAdmin/lib/chargeTerms.repo.ts
SwimSyncAdmin/lib/waMessage.ts
SwimSyncAdmin/lib/referralDiscount.ts
SwimSyncAdmin/lib/money.ts
SwimSyncAdmin/lib/packageSizes.repo.ts
SwimSyncAdmin/app/(admin)/accounting/page.tsx
SwimSyncAdmin/app/(admin)/invoices/page.tsx
SwimSyncAdmin/app/(admin)/packages/page.tsx
SwimSyncAdmin/app/(admin)/lessons/[classId]/[date]/page.tsx
SwimSyncAdmin/app/(admin)/settings/missed-lessons/page.tsx
SwimSyncAdmin/app/(admin)/settings/coach-pay/page.tsx
SwimSyncAdmin/app/(admin)/wages/page.tsx
SwimSyncAdmin/app/(admin)/substitutes/dao/substitutes.repo.ts
SwimSyncAdmin/app/(admin)/referrals/dao/referrals.rpc.ts
SwimSyncAdmin/app/(admin)/makeups/dao/makeups.rpc.ts
SwimSyncAdmin/app/(admin)/trials/dao/trials.rpc.ts
SwimSyncAdmin/app/(admin)/coaches/dao/coaches.repo.ts
SwimSyncAdmin/app/(admin)/coaches/domain/useRateEditor.ts
SwimSyncAdmin/app/(admin)/coaches/ui/RateModal.tsx
SwimSyncAdmin/components/useNotReceived.ts
SwimSyncAdmin/components/NotReceived.tsx
SwimSyncAdmin/components/PackageChip.tsx
SwimSyncAdmin/components/StartsOnField.tsx
SwimSyncAdmin/components/WhatsAppQueue.tsx
SwimSyncAdmin/components/PaymentTagField.tsx
SwimSyncAdmin/lib/tenantSettings.repo.ts
SwimSyncAdmin/lib/enrolmentStart.rpc.ts
SwimSyncAdmin/lib/enrolmentStart.ts
SwimSyncAdmin/app/(admin)/students/domain/useAddClass.ts
SwimSyncAdmin/app/(admin)/students/domain/useAddStudent.ts
SwimSyncAdmin/lib/sessionRoster.ts
SwimSyncAdmin/app/(admin)/unassigned/domain/useUnassigned.ts
SwimSyncAdmin/lib/calendarData.ts
SwimSyncAdmin/lib/calendarLessons.ts
SwimSyncApp/lib/coachRoster.ts
SwimSyncApp/lib/sessionMainCoach.ts
SwimSyncAdmin/lib/studentStatus.ts
SwimSyncApp/lib/studentStatus.ts
SwimSyncApp/lib/qrPicture.ts
SwimSyncApp/lib/referralPromise.ts
SwimSyncApp/lib/onSale.ts
SwimSyncApp/app/(parent)/home/index.tsx
SwimSyncApp/features/public-invoice/dao/publicInvoice.api.ts
SwimSyncApp/features/public-package/ui/OfferCard.tsx
SwimSyncApp/features/coach-settings/ui/PayNowQrCard.tsx
SwimSyncApp/features/coach-settings/dao/coachPay.repo.ts
SwimSyncApp/features/coach-settings/domain/useCoachSettings.ts
SwimSyncApp/features/family/index.tsx
SwimSyncApp/features/mark-attendance/index.tsx
SwimSyncApp/app/(parent)/billing/invoice/[id].tsx
SwimSyncApp/app/(coach)/classes/[id]/attendance.tsx
SwimSyncApp/app/(coach)/pay/index.tsx
SwimSyncApp/app/(coach)/schedule/index.tsx
SwimSyncApp/app/(coach)/week/index.tsx
SwimSyncApp/app/(coach)/settings/index.tsx
SwimSyncApp/app/invoice/[token].tsx
SwimSyncApp/app/package/[token].tsx
SwimSyncApp/lib/attendanceSession.ts
SwimSyncApp/lib/invoiceLabel.ts
SwimSyncApp/lib/paynow.ts
SwimSyncApp/lib/packageCoverage.ts
SwimSyncApp/lib/payoutBreakdown.ts
SwimSyncApp/package-lock.json
supabase/functions/generate-invoices/core.ts
supabase/functions/public-invoice/index.ts
supabase/functions/public-package/index.ts
supabase/functions/package-emails/index.ts
supabase/migrations/probe.sql
supabase/config.toml
PATHS

file='SwimSyncAdmin/app/api/generate-invoices/route.ts'
mv "$file" moved.ts
commit_change "$file" moved.ts
expect 1 rename "$file"
file=$'SwimSyncApp/features/family/odd\tname.ts'
echo fixture >"$file"
commit_change "$file"
expect 1 unusual "$file"

mkdir -p docs 'SwimSyncAdmin/app/(admin)/holidays-old'
echo docs >docs/guide.md
commit_change docs/guide.md
expect 0 docs
touch 'SwimSyncAdmin/app/(admin)/holidays-old/page.tsx' SwimSyncAdmin/lib/lessonReviewer.ts
commit_change 'SwimSyncAdmin/app/(admin)/holidays-old/page.tsx' SwimSyncAdmin/lib/lessonReviewer.ts
expect 0 unrelated
touch SwimSyncApp/features/coach-settings/ui/Account.tsx
commit_change SwimSyncApp/features/coach-settings/ui/Account.tsx
expect 0 account

echo mixed >>docs/guide.md
echo mixed >>supabase/config.toml
commit_change docs/guide.md supabase/config.toml
expect 1 mixed supabase/config.toml
range_base="$FREEZE_BASE"
echo later >>docs/guide.md
commit_change docs/guide.md
expect 0 docs-at-tip
FREEZE_BASE="$range_base" expect 1 full-range supabase/config.toml
FREEZE_BASE="$range_base"
echo 2999-01-01 >"$marker"
expect 0 future
mv "$marker" disabled
expect 0 disabled
echo 2000-01-01 >"$marker"
expect 1 active supabase/config.toml
FREEZE_BASE=HEAD expect 0 unchanged
FREEZE_BASE=missing expect 2 unknown-base
git update-ref refs/remotes/origin/main HEAD
FREEZE_BASE= expect 2 empty-base
node "$ROOT/scripts/test-freeze-workflow.mjs" "$range_base"
echo '[' >"$list"
expect 2 invalid-pattern
: >"$list"
expect 2 empty-list
cp "$ROOT/$list" "$list"
git symbolic-ref HEAD refs/heads/unborn
expect 2 failed-diff

echo "Billing freeze: $pass passed, $fail failed"
[[ "$fail" == 0 ]]
