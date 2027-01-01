#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../../.. && pwd)"

TESTS=(
  test/billing.test.ts
  test/cancelledLessons.test.ts
  test/classDeactivation.test.ts
  test/clock.test.ts
  test/closedSpans.test.ts
  test/completeness.test.ts
  test/createdEmails.test.ts
  test/credit.test.ts
  test/dates.test.ts
  test/email.test.ts
  test/emailClaim.test.ts
  test/emailRecipients.test.ts
  test/emailRetry.test.ts
  test/enrolmentSpans.test.ts
  test/fixtureGuard.test.ts
  test/guards.test.ts
  test/guestOnlyClass.test.ts
  test/invoices.test.ts
  test/isolation.test.ts
  test/makeups.test.ts
  test/monthlyRun.test.ts
  test/multiClass.test.ts
  test/orderingGuard.test.ts
  test/packages.test.ts
  test/paymentTag.test.ts
  test/rates.test.ts
  test/runLog.test.ts
  test/seal.test.ts
  test/speed.test.ts
  test/tally.test.ts
  test/trials.test.ts
  test/unclaimed.test.ts
  test/unpriced.test.ts
  test/wave6.test.ts
  ../credit-note-emails/test/core.test.ts
  ../credit-note-emails/test/email.test.ts
  ../package-emails/test/email.test.ts
  ../package-emails/test/packageEmailMapping.test.ts
  ../public-invoice/core.test.ts
  ../public-package/core.test.ts
  ../_shared/appUrl.test.ts
  ../_shared/cors.test.ts
  ../entryPoints.test.ts
  ../tierBoundaries.test.ts
)

listed=$(for t in "${TESTS[@]}"; do (cd "$(dirname "$t")" && echo "$(pwd)/$(basename "$t")"); done | sort)
found=$(find "$ROOT/supabase/functions" -name '*.test.ts' ! -path '*/bench/*' | sort)
if [[ "$listed" != "$found" ]]; then
  echo "✗ test.sh's TESTS list does not match the *.test.ts files on disk:" >&2
  diff <(echo "$listed") <(echo "$found") | sed -n 's/^</  listed, not on disk:/p; s/^>/  on disk, NOT RUN:   /p' >&2 || true
  exit 2
fi

eval "$(cd "$ROOT" && supabase status -o env)"
export SUPABASE_URL="${API_URL}"
export SERVICE_ROLE_KEY ANON_KEY

"$ROOT/scripts/clock-unpin.sh" --check || exit 2

exec deno test --allow-net --allow-env --allow-read=.. "${TESTS[@]}"
