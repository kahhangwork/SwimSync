#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cases="$(cat scripts/contact-phone-cases.json)"
local_sql() {
  docker exec -i supabase_db_SwimSync psql -XAtq -U postgres -d postgres -v ON_ERROR_STOP=1 -v contact_cases="$cases"
}
sed '/^\\ir student-phone-contract.sql/r scripts/student-phone-contract.sql
     /^\\ir student-phone-contract.sql/d' scripts/rehearse-contact-phones.sql | local_sql

legacy_case() {
  local file="supabase/tests/$1.test.sql" marker="$2" result
  [[ "$(grep -Ec "$marker" "$file")" == 1 ]] || { echo "Expected one historical setup in $file"; exit 1; }
  if grep -Ei '^[[:space:]]*(COMMIT|END TRANSACTION);' "$file"; then exit 1; fi
  result="$(sed "/$marker/r scripts/student-phone-contract.sql" "$file" | local_sql)"
  if ! grep -q '^1\.\.' <<<"$result" || grep -Eq '^not ok|^# Looks like' <<<"$result"; then
    echo "$result"
    exit 1
  fi
  echo "$1 passed with checks installed after historical data"
}
legacy_case student_merge "^UPDATE students SET provisional_contact_phone='964'"
legacy_case admin_edit_family_details "^UPDATE profiles SET phone=' 964 '"
legacy_case referrals "^UPDATE profiles SET phone='[+]65 9123 4567'"

{
  echo 'BEGIN;'
  cat .claude/skills/run-ui-playwright/drivers/fixtures-contact-details.sql
  cat scripts/student-phone-contract.sql
  cat <<'SQL'
DO $$
BEGIN
  UPDATE students SET provisional_contact_phone='+6591234567'
    WHERE id='cd000000-0000-0000-0000-000000000011' AND provisional_contact_phone='964';
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing legacy phone'; END IF;
END
$$;
ROLLBACK;
SQL
} | local_sql
echo "Contact validation and rollback passed"
