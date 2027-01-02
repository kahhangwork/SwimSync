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
SwimChapterAdmin/app/api/generate-invoices/route.ts
SwimChapterAdmin/app/api/resend-invoice-email/route.ts
SwimChapterAdmin/app/(admin)/holidays/dao/holidays.repo.ts
SwimChapterAdmin/app/(admin)/classes/page.tsx
SwimChapterAdmin/app/(admin)/dashboard/dao/coverage.ts
SwimChapterAdmin/app/(admin)/dashboard/ui/CoverageFollowup.tsx
SwimChapterAdmin/app/(admin)/dashboard/page.tsx
SwimChapterAdmin/app/(admin)/layout.tsx
SwimChapterAdmin/components/BillingRoutes.tsx
SwimChapterAdmin/components/LessonReview.tsx
SwimChapterAdmin/lib/lessonReview.ts
SwimChapterAdmin/lib/holidayClasses.ts
SwimChapterAdmin/lib/lessonAttribution.ts
SwimChapterAdmin/lib/attendanceLabels.ts
SwimChapterAdmin/lib/classCoverage.ts
SwimChapterAdmin/lib/unmarkedLessonCount.ts
SwimChapterAdmin/lib/packageNames.ts
SwimChapterAdmin/lib/paymentTag.rpc.ts
SwimChapterAdmin/lib/classPrice.rpc.ts
SwimChapterAdmin/lib/classPrice.ts
SwimChapterAdmin/lib/chargeTerms.repo.ts
SwimChapterAdmin/lib/waMessage.ts
SwimChapterAdmin/lib/referralDiscount.ts
SwimChapterAdmin/lib/money.ts
SwimChapterAdmin/lib/packageSizes.repo.ts
SwimChapterAdmin/app/(admin)/accounting/page.tsx
SwimChapterAdmin/app/(admin)/invoices/page.tsx
SwimChapterAdmin/app/(admin)/packages/page.tsx
SwimChapterAdmin/app/(admin)/lessons/[classId]/[date]/page.tsx
SwimChapterAdmin/app/(admin)/settings/missed-lessons/page.tsx
SwimChapterAdmin/app/(admin)/settings/coach-pay/page.tsx
SwimChapterAdmin/app/(admin)/wages/page.tsx
SwimChapterAdmin/app/(admin)/substitutes/dao/substitutes.repo.ts
SwimChapterAdmin/app/(admin)/referrals/dao/referrals.rpc.ts
SwimChapterAdmin/app/(admin)/makeups/dao/makeups.rpc.ts
SwimChapterAdmin/app/(admin)/trials/dao/trials.rpc.ts
SwimChapterAdmin/app/(admin)/coaches/dao/coaches.repo.ts
SwimChapterAdmin/app/(admin)/coaches/domain/useRateEditor.ts
SwimChapterAdmin/app/(admin)/coaches/ui/RateModal.tsx
SwimChapterAdmin/components/useNotReceived.ts
SwimChapterAdmin/components/NotReceived.tsx
SwimChapterAdmin/components/PackageChip.tsx
SwimChapterAdmin/components/StartsOnField.tsx
SwimChapterAdmin/components/WhatsAppQueue.tsx
SwimChapterAdmin/components/PaymentTagField.tsx
SwimChapterAdmin/lib/tenantSettings.repo.ts
SwimChapterAdmin/lib/enrolmentStart.rpc.ts
SwimChapterAdmin/lib/enrolmentStart.ts
SwimChapterAdmin/app/(admin)/students/domain/useAddClass.ts
SwimChapterAdmin/app/(admin)/students/domain/useAddStudent.ts
SwimChapterAdmin/lib/sessionRoster.ts
SwimChapterAdmin/app/(admin)/unassigned/domain/useUnassigned.ts
SwimChapterAdmin/lib/calendarData.ts
SwimChapterAdmin/lib/calendarLessons.ts
SwimChapterApp/lib/coachRoster.ts
SwimChapterApp/lib/sessionMainCoach.ts
SwimChapterAdmin/lib/studentStatus.ts
SwimChapterApp/lib/studentStatus.ts
SwimChapterApp/lib/qrPicture.ts
SwimChapterApp/lib/referralPromise.ts
SwimChapterApp/lib/onSale.ts
SwimChapterApp/app/(parent)/home/index.tsx
SwimChapterApp/features/public-invoice/dao/publicInvoice.api.ts
SwimChapterApp/features/public-package/ui/OfferCard.tsx
SwimChapterApp/features/coach-settings/ui/PayNowQrCard.tsx
SwimChapterApp/features/coach-settings/dao/coachPay.repo.ts
SwimChapterApp/features/coach-settings/domain/useCoachSettings.ts
SwimChapterApp/features/family/index.tsx
SwimChapterApp/features/mark-attendance/index.tsx
SwimChapterApp/app/(parent)/billing/invoice/[id].tsx
SwimChapterApp/app/(coach)/classes/[id]/attendance.tsx
SwimChapterApp/app/(coach)/pay/index.tsx
SwimChapterApp/app/(coach)/schedule/index.tsx
SwimChapterApp/app/(coach)/week/index.tsx
SwimChapterApp/app/(coach)/settings/index.tsx
SwimChapterApp/app/invoice/[token].tsx
SwimChapterApp/app/package/[token].tsx
SwimChapterApp/lib/attendanceSession.ts
SwimChapterApp/lib/invoiceLabel.ts
SwimChapterApp/lib/paynow.ts
SwimChapterApp/lib/packageCoverage.ts
SwimChapterApp/lib/payoutBreakdown.ts
SwimChapterApp/package-lock.json
supabase/functions/generate-invoices/core.ts
supabase/functions/public-invoice/index.ts
supabase/functions/public-package/index.ts
supabase/functions/package-emails/index.ts
supabase/migrations/probe.sql
supabase/config.toml
PATHS

file='SwimChapterAdmin/lib/money.ts'
file="${file/Chapter/Sync}"
mkdir -p "$(dirname "$file")"
echo fixture >"$file"
commit_change "$file"
expect 1 old-folder-name "$file"

file='SwimChapterAdmin/app/api/generate-invoices/route.ts'
mv "$file" moved.ts
commit_change "$file" moved.ts
expect 1 rename "$file"
file=$'SwimChapterApp/features/family/odd\tname.ts'
echo fixture >"$file"
commit_change "$file"
expect 1 unusual "$file"

mkdir -p docs 'SwimChapterAdmin/app/(admin)/holidays-old'
echo docs >docs/guide.md
commit_change docs/guide.md
expect 0 docs
touch 'SwimChapterAdmin/app/(admin)/holidays-old/page.tsx' SwimChapterAdmin/lib/lessonReviewer.ts
commit_change 'SwimChapterAdmin/app/(admin)/holidays-old/page.tsx' SwimChapterAdmin/lib/lessonReviewer.ts
expect 0 unrelated
touch SwimChapterApp/features/coach-settings/ui/Account.tsx
commit_change SwimChapterApp/features/coach-settings/ui/Account.tsx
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
