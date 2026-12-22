#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
FIXTURES="$ROOT/.claude/skills/run-ui-playwright/drivers"
DB_CONTAINER="supabase_db_$(awk -F'"' '/^project_id/ {print $2; exit}' "$ROOT/supabase/config.toml")"
docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || { echo "package_draw_race: $DB_CONTAINER is not running"; exit 1; }
"$ROOT/scripts/clock-unpin.sh" --check || exit 2

run() { docker exec -i -e PGAPPNAME="$1" "$DB_CONTAINER" psql -U postgres -d postgres -At -q -v ON_ERROR_STOP=1 -v VERBOSITY=verbose; }
sql() { printf '%s\n' "$1" | run race_check; }

PKG=e6d00000-0000-0000-0000-00000000e0b0
KID=e6d00000-0000-0000-0000-0000000005b0
INVOICE=e6d00000-0000-0000-0000-00000000f0b0
AS_ADMIN="SELECT set_config('request.jwt.claims', '{\"sub\":\"e6d00000-0000-0000-0000-0000000000a1\",\"role\":\"authenticated\"}', false) \\g /dev/null
SET ROLE authenticated;"

OUT="$(mktemp -d)"
clean() {
  sql "DELETE FROM invoice_items WHERE invoice_id = '$INVOICE'; DELETE FROM invoices WHERE id = '$INVOICE';" >"$OUT/clean" 2>&1 &&
    run race_fixture <"$FIXTURES/fixtures-package-draw-at-marking-teardown.sql" >"$OUT/clean" 2>&1 && return
  echo "not ok - the test data could not be removed: $(cat "$OUT/clean")"
  return 1
}
trap 'clean || true; rm -rf "$OUT"' EXIT

FAIL=0
expect() { if [ "$2" = "$3" ]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }
matches() { if [[ "$2" == *"$3"* ]]; then echo "ok - $1"; else echo "not ok - $1 (wanted '$3', got '$2')"; FAIL=1; fi; }

until_true() {
  for _ in $(seq 100); do
    [ "$(sql "$1")" = t ] && return 0
    sleep 0.1
  done
  return 1
}

race() {
  local first="$1" second="$2"
  printf '%s\n' "BEGIN;" "$first" "RESET ROLE;" "SELECT pg_sleep(4) \\g /dev/null" "COMMIT;" | run race_first >"$OUT/first" 2>&1 &
  local pid1=$!
  until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'race_first' AND wait_event = 'PgSleep')" \
    || { echo "not ok - the first session never finished its write: $(cat "$OUT/first")"; FAIL=1; }
  printf '%s\n' "$second" | run race_second >"$OUT/second" 2>&1 &
  local pid2=$!
  WAITED=no
  if until_true "SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE application_name = 'race_second' AND wait_event_type = 'Lock')"; then WAITED=yes; fi
  wait "$pid1" || { echo "not ok - the first session failed: $(cat "$OUT/first")"; FAIL=1; }
  wait "$pid2" || true
  SECOND="$(cat "$OUT/second")"
}

fresh() {
  clean
  run race_fixture <"$FIXTURES/fixtures-package-draw-at-marking.sql" >/dev/null
  sql "UPDATE parent_packages SET status = 'active' WHERE id = '$PKG';"
  LESSON="$(sql "SELECT a.lesson_session_id FROM attendance a JOIN lesson_sessions l ON l.id = a.lesson_session_id WHERE a.student_id = '$KID' ORDER BY l.session_date LIMIT 1;")"
  local query='{"search":"","searchField":"all","filters":{},"sort":{"key":"session_date","dir":"asc"},"offset":0,"limit":50}'
  local shown
  shown="$(sql "$AS_ADMIN
SELECT p#>>'{summary,fingerprint}' || '|' || (p#>>'{summary,thisPackage}') FROM package_backlog_page('$PKG', NULL, NULL, '$query') p;")"
  expect "the preview offers both marked lessons" "${shown#*|}" 2
  DRAW="$AS_ADMIN
SELECT draw_previewed_lessons('$PKG', NULL, NULL, '${shown%|*}');"
  CORRECT="UPDATE attendance SET status = 'absent' WHERE lesson_session_id = '$LESSON' AND student_id = '$KID';"
  BILL="INSERT INTO invoice_items (invoice_id, student_id, lesson_session_id, attendance_status, amount, class_title, session_date)
SELECT '$INVOICE', '$KID', l.id, 'present', 30, 'W6PD Backdate', l.session_date FROM lesson_sessions l WHERE l.id = '$LESSON';"
  sql "INSERT INTO invoices (id, parent_id, tenant_id, billing_month, gross_amount, net_amount, reference_number, public_token)
SELECT '$INVOICE', p.parent_id, p.tenant_id, to_char(l.session_date, 'YYYY-MM'), 30, 30, 'W6PD-RACE', md5(p.id::text)
  FROM parent_packages p, lesson_sessions l WHERE p.id = '$PKG' AND l.id = '$LESSON';"
}
state() {
  sql "SELECT (SELECT count(*) FROM package_applications WHERE parent_package_id = '$PKG' AND reversed_at IS NULL)
|| '/' || (SELECT value_remaining::int FROM parent_packages WHERE id = '$PKG')
|| '/' || (SELECT count(*) FROM invoice_items WHERE invoice_id = '$INVOICE');"
}

fresh
race "$CORRECT" "$DRAW"
expect "a draw waits for a correction already being saved" "$WAITED" yes
matches "…then refuses, because the lessons are no longer the ones shown" "$SECOND" PK004
expect "…and charges nothing for the lesson marked absent" "$(state)" 0/300/0

fresh
race "$DRAW" "$CORRECT"
expect "a correction waits for a draw already being saved" "$WAITED" yes
expect "…then gives that lesson's credit back" "$(state)" 1/270/0
expect "…and only that lesson's" "$(sql "SELECT a.status || '/' || (SELECT count(*) FROM package_applications p
  WHERE p.lesson_session_id = a.lesson_session_id AND p.student_id = a.student_id AND p.reversed_at IS NULL)
  FROM attendance a WHERE a.lesson_session_id = '$LESSON' AND a.student_id = '$KID';")" absent/0

fresh
race "$DRAW" "$BILL"
expect "an invoice line waits for a draw already being saved" "$WAITED" yes
matches "…then is refused, because the package paid" "$SECOND" PK002
expect "…so each lesson is paid once" "$(state)" 2/240/0

fresh
race "$BILL" "$DRAW"
expect "a draw waits for an invoice already being saved" "$WAITED" yes
matches "…then refuses, because the lessons are no longer the ones shown" "$SECOND" PK004
expect "…so the invoiced lesson is not also drawn" "$(state)" 0/300/1

clean || FAIL=1
exit "$FAIL"
