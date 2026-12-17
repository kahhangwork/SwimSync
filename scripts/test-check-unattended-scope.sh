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

t 'SwimSyncAdmin/app/(admin)/wages/page.tsx' REFUSE
t 'SwimSyncAdmin/app/(admin)/accounting/page.tsx' REFUSE
t 'SwimSyncAdmin/app/(admin)/invoices/page.tsx' REFUSE
t 'SwimSyncAdmin/app/api/generate-invoices/route.ts' REFUSE
t 'SwimSyncApp/features/coach-pay/CoachPayScreen.tsx' REFUSE
t 'SwimSyncApp/features/public-invoice/index.tsx' REFUSE
t 'SwimSyncApp/features/public-package/index.tsx' REFUSE
t 'SwimSyncApp/lib/markableFloor.ts' REFUSE
t 'SwimSyncAdmin/lib/billingMonths.ts' REFUSE
t 'supabase/migrations/20270101000000_probe.sql' REFUSE
t 'supabase/tests/probe.test.sql' REFUSE
t 'supabase/seed.sql' REFUSE
t 'SwimSyncAdmin/package-lock.json' REFUSE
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
t 'features/INDEX.tsv' REFUSE
t $'SwimSyncAdmin/app/(admin)/students/page.tsx\nSwimSyncAdmin/app/(admin)/wages/page.tsx' REFUSE

t 'SwimSyncAdmin/app/(admin)/students/page.tsx' allow
t 'SwimSyncAdmin/app/(admin)/locations/page.tsx' allow
t 'SwimSyncApp/features/coach-classes/index.tsx' allow
t 'SwimSyncAdmin/lib/adminNavLabels.ts' allow
t 'scripts/check-lint.sh' allow
t '.claude/skills/run-ui-playwright/drivers/verify-app-auth.mjs' allow
t 'docs/TESTING.md' allow
t 'SwimSyncAdmin/package.json' REFUSE
t '' allow

echo "check-unattended-scope: $pass passed, $fail failed"
((fail == 0))
