#!/usr/bin/env bash

set -uo pipefail
usage() {
  cat <<'USAGE'
Runs EVERY verify-*.mjs UI driver end to end — the entry point for the
nightly ui-drivers CI job, and runnable locally the same way.

WHY THIS EXISTS. check-fixture-roundtrip.sh closed the *loading* half of the
driver-rot gap; this closes the *asserting* half. Five drivers rotted silently
before it, every one found by accident — the decisive case being
verify-parent-claim.mjs, red from 58 MINUTES after it was written until
2026-08-04 while the product was correct the whole time. No static check can
catch "nobody ran it"; the only cure is running them (docs/BACKLOG_SHIPPED.md →
Run the UI drivers in CI, HANDOVER §8.29).

THE PROTOCOL, PER DRIVER — uniform, deliberately:

  1. supabase db reset           — most drivers document a reset prereq, and
                                   several mutate state through the real UI
                                   (parent-claim files+approves a claim,
                                   makeups books, tenant-provisioning creates
                                   a business). Fixture teardowns cannot undo
                                   UI writes; the next reset is the cleanup,
                                   so a SWEEP deliberately runs no teardown.
  2. docker restart kong         — §7.44: a reset leaves kong pointing at a
                                   dead auth container; every /auth/v1 call
                                   502s while docker reports both healthy.
  3. load the driver's fixture   — ON_ERROR_STOP=1 (§7.62: a half-loaded
                                   fixture reads as a product regression).
  4. node verify-<name>.mjs      — the driver's own exit code is the verdict,
                                   under a hard timeout so one hang cannot eat
                                   the whole sweep. After an exit 0, the checks it
                                   passed are compared with driver-check-floors.tsv:
                                   fewer is a FAIL, because a driver that lost a
                                   check still exits green. More is a ⚠ asking for
                                   the floor to be raised.
  5. --only, after a PASS        — the driver's fixtures-<x>-teardown.sql,
                                   (§7.272 Hit again ×3): with no next
                                   reset coming, the fixture's fixed ids
                                   stayed in the shared DB and the next
                                   check-fixture-roundtrip.sh / `supabase test
                                   db` failed on a duplicate key or a count.
                                   It cannot undo the driver's WRITES — only the
                                   fixture. Skipped after a failure so the
                                   state stays inspectable. A teardown that
                                   fails leaves the driver's own row PASS but
                                   the run exits 4: the fixture may still be loaded.

Uniformity is the point: no per-driver "does this one need a reset?" judgment
to rot. The price is wall clock, which a nightly job has to spend.

DO NOT run this beside a sibling worktree — it resets the shared database
repeatedly (§7.55). In CI nothing shares the stack.

Prereqs (the script verifies all four and refuses to start otherwise):
  supabase start
  supabase functions serve --env-file supabase/functions/.env --no-verify-jwt
    (all functions: public-invoice for payment-collection §7.84,
     generate-invoices for the drivers that press Generate)
  SwimChapterAdmin: npm run dev         (or ADMIN_URL=...)
  SwimChapterApp:   npx expo start --web (or EXPO_URL=...)

Usage:
  run-all-drivers.sh                 # the full sweep
  run-all-drivers.sh --only parent-claim
  run-all-drivers.sh --only parent-claim,levels   # a chosen list, commas or spaces
  run-all-drivers.sh --shard 2/5     # every 5th driver from the 2nd: one part of the nightly, or of an --only list
  run-all-drivers.sh --shard 2/5 --list   # print that selection and stop; needs no stack
  run-all-drivers.sh --only schedule-week --now '2026-10-01 07:59+08'
  TIMEOUT_SECS=1200 run-all-drivers.sh

--now '<ts WITH an offset>' — REPLAY A PAST MOMENT (docs/plans/PIN_DRIVER_CLOCK_PLAN.md).
The browser, PostgREST, the drivers' SQL, the fixtures and the engine all run
at that instant. Without it everything is on the real clock, exactly as before
(the nightly is unchanged; summary.md heads "Real clock").
  • The pin is validated and canonicalised by POSTGRES, once, to …Z: an offset
    is required (§7.337) and a FUTURE pin is refused (a frozen browser ahead of
    the real clock sees every fresh JWT as expired and refresh-loops).
  • Per driver: UNPIN → db reset → PIN (ALTER DATABASE … SET swimsync.now as
    supabase_admin; the local-only API row as postgres) → restart rest, then
    kong (§7.44) → auth up → PROOF: 3 consecutive rpc/app_now calls with the
    service key return the pin, else the driver is CANNOT SAY, never PASS →
    fixture → DRIVER_NOW=<pin> node … (lib.mjs pins every browser context and
    refuses a half-pinned stack).
  • Unpin BEFORE every reset: migrations run before seed.sql restores lock 1, so
    a pinned session mid-reset RAISEs.
  • Only a driver marked `// clock: pinnable` runs pinned. One with no marker is
    SKIPPED (not pinnable) — `--only` on it exits 2. An `own-literal` driver
    runs under --only (its pinned proof) and in a sweep only once listed in
    OWN_LITERAL_PROVEN below. Any SKIPPED makes the sweep exit 3, never 0.
  • A trap on EXIT/INT/TERM runs scripts/clock-unpin.sh (API row first, then
    RESET) and asserts the stack is back on the real clock.
  • Refused (exit 2): together with AFTER_RESET_SQL (two clock mechanisms); an
    API_URL that is not http://127.0.0.1:* / http://localhost:* (any mode).
  ⚠ Never beside a sibling worktree, `supabase test db` or the Deno suite — it
    changes database-level state on the shared stack.

Exit: 0 all passed · 1 a failure · 2 refused · 3 (--now) nothing failed but a
driver was SKIPPED (not pinnable) · 4 (--only) the driver passed but its fixture
was not torn down.

Output: per-driver logs + screenshots under $RUN_DIR (printed at start),
summary.md alongside them — the CI job posts that file into the rolling
rot issue.
USAGE
}
SELF="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(dirname "$SELF")"
ROOT="$(git rev-parse --show-toplevel)"
[[ ! -e "$ROOT/.git/swimsync-candidate" ]] || { echo "Isolated candidate: shared stack forbidden" >&2; exit 2; }

ONLY=""
NOW_IN=""
SHARD=""
LIST=0
while (($#)); do
  case "$1" in
    --only) ONLY="${2:-}"; [[ "$ONLY" == *[!,[:space:]]* ]] || { echo "--only needs a driver name" >&2; exit 2; }; shift 2 ;;
    --shard) SHARD="${2:-}"; [[ -n "$SHARD" ]] || { echo "--shard needs <part>/<parts>" >&2; exit 2; }; shift 2 ;;
    --list) LIST=1; shift ;;
    --now) NOW_IN="${2:-}"; [[ -n "$NOW_IN" ]] || { echo "--now needs a timestamp with an offset" >&2; exit 2; }; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done

if [[ -n "$SHARD" ]]; then
  [[ "$SHARD" =~ ^([1-9][0-9]?)/([1-9][0-9]?)$ ]] && ((BASH_REMATCH[1] <= BASH_REMATCH[2])) \
    || { echo "✗ --shard '$SHARD' is not <part>/<parts>, e.g. 2/5" >&2; exit 2; }
  SHARD_I="${BASH_REMATCH[1]}" SHARD_N="${BASH_REMATCH[2]}"
fi

PICKED=()
[[ -z "$ONLY" ]] || IFS=$' \t\n' read -r -d '' -a PICKED < <(printf '%s\0' "${ONLY//,/ }")
for name in ${PICKED[@]+"${PICKED[@]}"}; do
  [[ -f "verify-$name.mjs" ]] || { echo "✗ no such driver: $name" >&2; exit 2; }
done
is_picked() {
  local p
  for p in ${PICKED[@]+"${PICKED[@]}"}; do [[ "$p" == "$1" ]] && return 0; done
  return 1
}

DRIVERS=()
seen=0
for f in verify-*.mjs; do
  name="${f#verify-}"; name="${name%.mjs}"
  if [[ -n "$ONLY" ]] && ! is_picked "$name"; then continue; fi
  seen=$((seen + 1))
  if [[ -n "$SHARD" ]] && (((seen - 1) % SHARD_N != SHARD_I - 1)); then continue; fi
  DRIVERS+=("$name")
done
[[ -z "$ONLY" ]] || ((seen <= 15)) || { echo "✗ $seen drivers named, and 15 is the most. A full sweep runs only on the user's word" >&2; exit 2; }
if ((${#DRIVERS[@]} == 0)); then
  echo "✗ no drivers matched${ONLY:+ --only $ONLY}${SHARD:+ --shard $SHARD}" >&2
  exit 2
fi
if ((LIST)); then printf '%s\n' "${DRIVERS[@]}"; exit 0; fi

TIMEOUT_SECS="${TIMEOUT_SECS:-900}"
API_URL="${API_URL:-http://127.0.0.1:54321}"

if [[ ! "$API_URL" =~ ^http://(127\.0\.0\.1|localhost):[0-9]+/?$ ]]; then
  echo "✗ API_URL=$API_URL is not a local stack — refusing" >&2
  exit 2
fi
if [[ -n "$NOW_IN" && -n "${AFTER_RESET_SQL:-}" ]]; then
  echo "✗ --now and AFTER_RESET_SQL together: two clock mechanisms — use one" >&2
  exit 2
fi
OWN_LITERAL_PROVEN=(edit-child student-identity tz-saturday)

eval "$(cd "$(git rev-parse --show-toplevel)" && supabase status -o env 2>/dev/null | grep -E '^(ANON_KEY|SERVICE_ROLE_KEY)=')"
export ANON_KEY SERVICE_ROLE_KEY
export ADMIN_URL="${ADMIN_URL:-http://localhost:3000}"
export EXPO_URL="${EXPO_URL:-http://localhost:8081}"
RUN_DIR="${RUN_DIR:-$(mktemp -d)}"
mkdir -p "$RUN_DIR"

fixture_for() {
  case "$1" in
    bulk-setall|parent-attendance) echo "fixtures-unmarked-lessons.sql" ;;
    edit-child|levels|level-skills) echo "fixtures-student-identity.sql" ;;
    parent-pay-claim) echo "fixtures-payment-collection.sql" ;;
    smoke-app) echo "fixtures-payment-collection.sql" ;;
    schedule-week) echo "fixtures-stale-screen.sql" ;;
    child-profile|invoice-detail) echo "fixtures-parent-detail.sql" ;;
    admin-lesson-detail) echo "fixtures-admin-calendar.sql" ;;
    cancel-lesson) echo "fixtures-admin-calendar.sql" ;;
    tenant-branding) ;;
    *) [[ -f "fixtures-$1.sql" ]] && echo "fixtures-$1.sql" || true ;;
  esac
}

DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
KONG_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_kong_SwimSync' || true)"
if [[ -z "$DB_CONTAINER" || -z "$KONG_CONTAINER" ]]; then
  echo "✗ no running supabase_db_SwimSync/supabase_kong_SwimSync container — \`supabase start\` first" >&2
  exit 1
fi

psql_file() {
  docker exec -i "$DB_CONTAINER" \
    psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q < "$1"
}

http_code() { curl -s -o /dev/null -w '%{http_code}' --max-time 10 "$1"; }

wait_for_auth() {
  local i code
  for ((i = 0; i < 60; i++)); do
    code="$(http_code "$API_URL/auth/v1/health")"
    [[ "$code" == "200" || "$code" == "401" ]] && return 0
    sleep 2
  done
  echo "✗ auth never came back through kong (last code: $code)" >&2
  return 1
}

preflight() {
  local ok=0 code
  node -e "import('playwright-core').then(()=>process.exit(0),()=>process.exit(1))" 2>/dev/null || \
    { echo "✗ playwright-core not installed — run: npm ci  (in drivers/)" >&2; ok=1; }
  node check-lib-press.mjs >/dev/null 2>&1 || \
    { echo "✗ lib.mjs press helpers fail their self-test — run: node check-lib-press.mjs  (in drivers/)" >&2; ok=1; }
  code="$(http_code "$ADMIN_URL")"
  [[ "$code" == "000" ]] && { echo "✗ admin not answering at $ADMIN_URL — cd SwimChapterAdmin && npm run dev" >&2; ok=1; }
  code="$(http_code "$EXPO_URL")"
  [[ "$code" == "000" ]] && { echo "✗ expo not answering at $EXPO_URL — cd SwimChapterApp && npx expo start --web" >&2; ok=1; }
  code="$(functions_code "$API_URL/functions/v1/public-invoice?token=preflight")"
  [[ "$code" == "503" || "$code" == "000" ]] && { echo "✗ edge functions not served (public-invoice → $code) — supabase functions serve --env-file supabase/functions/.env --no-verify-jwt" >&2; ok=1; }
  code="$(functions_code "$API_URL/functions/v1/generate-invoices")"
  [[ "$code" == "503" || "$code" == "000" ]] && { echo "✗ edge functions not served (generate-invoices → $code) — same fix as above" >&2; ok=1; }
  return $ok
}

functions_code() {
  local i code
  for ((i = 0; i < 30; i++)); do
    code="$(http_code "$1")"
    [[ "$code" != "503" && "$code" != "000" ]] && break
    sleep 2
  done
  echo "$code"
}

run_with_timeout() {
  local log="$1"; shift
  "$@" > "$log" 2>&1 &
  local pid=$!
  (
    local i
    for ((i = 0; i < TIMEOUT_SECS; i++)); do
      sleep 1
      kill -0 "$pid" 2>/dev/null || exit 0
    done
    kill "$pid" 2>/dev/null
    sleep 5
    kill -9 "$pid" 2>/dev/null
  ) &
  local watcher=$!
  wait "$pid"
  local rc=$?
  kill "$watcher" 2>/dev/null
  wait "$watcher" 2>/dev/null
  return $rc
}

UNPIN="$ROOT/scripts/clock-unpin.sh"
if ! "$UNPIN" --check 2> /dev/null; then
  "$UNPIN" > /dev/null || { echo "✗ a stale clock pin could not be cleared — run scripts/clock-unpin.sh" >&2; exit 1; }
  echo "⚠ cleared a stale clock pin"
fi

PIN=""
if [[ -n "$NOW_IN" ]]; then
  REST_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_rest_SwimSync' || true)"
  [[ -n "$REST_CONTAINER" ]] || { echo "✗ no running supabase_rest_SwimSync container — \`supabase start\` first" >&2; exit 1; }
  [[ -n "${SERVICE_ROLE_KEY:-}" ]] || { echo "✗ no SERVICE_ROLE_KEY from \`supabase status\` — the pin proof needs it" >&2; exit 1; }

  PIN="$(printf '%s\n' "SELECT CASE
      WHEN :'pin' !~ '([+-][0-9]{2}(:?[0-9]{2})?|Z)\$' THEN 'ERR no UTC offset'
      WHEN (:'pin')::timestamptz > pg_catalog.now() THEN 'ERR in the future'
      ELSE to_char((:'pin')::timestamptz AT TIME ZONE 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') END;" \
    | docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -Atq -v ON_ERROR_STOP=1 -v pin="$NOW_IN" 2>&1)" \
    || { echo "✗ --now '$NOW_IN' is not a timestamp: $PIN" >&2; exit 2; }
  if [[ ! "$PIN" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
    echo "✗ --now '$NOW_IN' refused: ${PIN#ERR } — give a PAST moment with an offset, e.g. '2026-10-01 07:59+08'" >&2
    exit 2
  fi

  on_exit() {
    "$UNPIN" > "$RUN_DIR/clock-unpin.log" 2>&1 \
      || { echo "✗ STACK LEFT PINNED — run scripts/clock-unpin.sh" >&2; sed 's/^/    /' "$RUN_DIR/clock-unpin.log" >&2; }
  }
  trap on_exit EXIT
  trap 'exit 130' INT TERM
fi

pin_stack() {
  docker exec -i "$DB_CONTAINER" psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q \
    -c "ALTER DATABASE postgres SET swimsync.now = '$PIN'" \
  && docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -q \
    -c "INSERT INTO private.clock_api_pin_enabled VALUES (true) ON CONFLICT DO NOTHING"
}

rpc_is_pin() {
  local got
  got="$(curl -s --max-time 10 -X POST "$API_URL/rest/v1/rpc/app_now" \
    -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" -d '{}' || true)"
  echo "$got" >> "$1"
  [[ "$(printf '%s\n' "SELECT ((:'v')::jsonb #>> '{}')::timestamptz = (:'pin')::timestamptz;" \
    | docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -Atq -v v="$got" -v pin="$PIN" 2>> "$1")" == t ]]
}

prove_pin() {
  local log="$1" i n=0
  for ((i = 0; i < 30; i++)); do
    [[ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 -X POST "$API_URL/rest/v1/rpc/app_now" \
      -H "apikey: $SERVICE_ROLE_KEY" -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
      -H "Content-Type: application/json" -d '{}')" == 2?? ]] && break
    sleep 1
  done
  for ((i = 0; i < 3; i++)); do rpc_is_pin "$log" && n=$((n + 1)); done
  ((n == 3))
}

marker_of() {
  head -n 40 "$1" | sed -n -E 's#^// clock: (pinnable|own-literal)$#\1#p' | head -1
}

if [[ -n "$PIN" ]]; then
  for name in ${PICKED[@]+"${PICKED[@]}"}; do
    [[ -n "$(marker_of "verify-$name.mjs")" ]] && continue
    echo "✗ verify-$name.mjs has no '// clock: pinnable' marker — it cannot run under --now (it would run half-pinned)" >&2
    exit 2
  done
fi

preflight || { echo "✗ preflight failed — fix the line(s) above and re-run" >&2; exit 1; }

if [[ -z "${CI:-}" && -z "${ALLOW_BATTERY:-}" ]] && command -v pmset >/dev/null; then
  power="$(pmset -g batt 2>/dev/null || true)"
  if [[ "$power" == *"Battery Power"* ]]; then
    echo "✗ on battery: a lid-close sleep stalls a driver batch with no error, and caffeinate cannot stop it (§7.370)." >&2
    echo "  Plug in, or keep the lid open and re-run with ALLOW_BATTERY=1." >&2
    exit 1
  fi
fi

node selftest-lib.mjs > "$RUN_DIR/selftest-lib.log" 2>&1 || {
  grep '✗' "$RUN_DIR/selftest-lib.log" >&2 || tail -20 "$RUN_DIR/selftest-lib.log" >&2
  echo "✗ lib.mjs self-test failed — every driver shares these helpers, so none would mean anything (log: $RUN_DIR/selftest-lib.log)" >&2
  exit 1
}

[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "✗ TZ=Asia/Singapore is not +0800 here — install tzdata" >&2; exit 2; }
START_SG_DATE="$(TZ=Asia/Singapore date +%F)"
if [[ -z "$NOW_IN" && -z "${CI:-}" && -z "${ALLOW_MIDNIGHT:-}" && "$(TZ=Asia/Singapore date +%H%M)" > 2344 ]]; then
  echo "✗ it is $(TZ=Asia/Singapore date +%H:%M) SGT: a real-clock run would straddle midnight, and the fixture's date and the driver's date would disagree (§7.374)." >&2
  echo "  Pin it: --now '$START_SG_DATE 12:00+08', or wait until after 00:00 (ALLOW_MIDNIGHT=1 to override)." >&2
  exit 1
fi

for warm in "$ADMIN_URL/login" "$EXPO_URL/login"; do
  echo "warming $warm (first compile)"
  curl -s -o /dev/null --max-time 180 "$warm" || echo "  (no answer within 180 s — the first driver may still meet a cold compile, §7.108)"
done

echo "run dir: $RUN_DIR"
echo "running ${#DRIVERS[@]} driver(s), ${TIMEOUT_SECS}s timeout each"
if [[ -n "$PIN" ]]; then echo "Pinned at: $PIN  (--now '$NOW_IN')"; else echo "Real clock"; fi
echo

SUMMARY="$RUN_DIR/summary.md"
{
  if [[ -n "$PIN" ]]; then echo "Pinned at: $PIN"; else echo "Real clock"; fi
  echo
  echo "| driver | result | score | secs |"
  echo "|---|---|---|---|"
} > "$SUMMARY"

FAILED=()
SKIPPED=()
FLOOR_NOTES=()
TEARDOWN_FAILED=""
PASSED=0
for name in "${DRIVERS[@]}"; do
  driver="verify-$name.mjs"
  fixture="$(fixture_for "$name")"
  log="$RUN_DIR/$name.log"

  if [[ -n "$PIN" ]]; then
    m="$(marker_of "$driver")"
    proven=0
    for p in "${OWN_LITERAL_PROVEN[@]+"${OWN_LITERAL_PROVEN[@]}"}"; do [[ "$p" == "$name" ]] && proven=1; done
    if [[ -z "$m" ]] || [[ "$m" == own-literal && -z "$ONLY" && $proven == 0 ]]; then
      printf '── %s\n  – SKIPPED (not pinnable%s)\n' "$driver" "${m:+: own-literal, not yet proven pinned}"
      echo "| $name | SKIPPED (not pinnable) | — | 0 |" >> "$SUMMARY"
      SKIPPED+=("$name")
      continue
    fi
  fi
  export SHOT_DIR="$RUN_DIR/shots-$name"
  mkdir -p "$SHOT_DIR"
  rm -f "$SHOT_DIR/visits.txt"
  started=$SECONDS

  printf '── %s%s\n' "$driver" "${fixture:+  (+ $fixture)}"

  if [[ -n "$PIN" ]] && ! "$UNPIN" > "$RUN_DIR/$name.unpin.log" 2>&1; then
    echo "  ✗ could not unpin before the reset — aborting the sweep" >&2
    sed 's/^/      /' "$RUN_DIR/$name.unpin.log" >&2
    echo "| $name | ABORT (unpin failed) | — | $((SECONDS - started)) |" >> "$SUMMARY"
    FAILED+=("$name (unpin failed)")
    break
  fi
  if ! (cd "$ROOT" && supabase db reset) > "$RUN_DIR/$name.reset.log" 2>&1; then
    echo "  ✗ supabase db reset failed — the stack is broken, aborting the sweep" >&2
    tail -15 "$RUN_DIR/$name.reset.log" | sed 's/^/      /' >&2
    echo "| $name | ABORT (db reset failed) | — | $((SECONDS - started)) |" >> "$SUMMARY"
    FAILED+=("$name (db reset failed)")
    break
  fi
  if [[ -n "$PIN" ]]; then
    if ! pin_stack > "$RUN_DIR/$name.pin.log" 2>&1; then
      echo "  ✗ could not pin the stack — aborting the sweep" >&2
      sed 's/^/      /' "$RUN_DIR/$name.pin.log" >&2
      echo "| $name | ABORT (pin failed) | — | $((SECONDS - started)) |" >> "$SUMMARY"
      FAILED+=("$name (pin failed)")
      break
    fi
    docker restart "$REST_CONTAINER" > /dev/null
  fi
  docker restart "$KONG_CONTAINER" > /dev/null
  wait_for_auth || { FAILED+=("$name (auth 502 after reset)"); echo "| $name | ABORT (auth) | — | $((SECONDS - started)) |" >> "$SUMMARY"; break; }
  if [[ -n "$PIN" ]] && ! prove_pin "$RUN_DIR/$name.proof.log"; then
    echo "  ✗ CANNOT SAY — rpc/app_now did not return the pin 3 times in a row (log: $name.proof.log)"
    echo "| $name | CANNOT SAY (clock proof) | — | $((SECONDS - started)) |" >> "$SUMMARY"
    FAILED+=("$name (cannot say: the API did not prove the pin)")
    continue
  fi

  if [[ -n "${AFTER_RESET_SQL:-}" ]]; then
    if ! psql_file "$AFTER_RESET_SQL" > "$RUN_DIR/$name.after-reset.log" 2>&1; then
      echo "  ✗ AFTER_RESET_SQL ($AFTER_RESET_SQL) did not apply — driver skipped"
      tail -15 "$RUN_DIR/$name.after-reset.log" | sed 's/^/      /'
      echo "| $name | AFTER_RESET_SQL FAILED | — | $((SECONDS - started)) |" >> "$SUMMARY"
      FAILED+=("$name (AFTER_RESET_SQL)")
      continue
    fi
  fi

  if [[ -n "$fixture" ]]; then
    if ! psql_file "$fixture" > "$RUN_DIR/$name.fixture.log" 2>&1; then
      echo "  ✗ $fixture did not load (§7.62) — driver skipped, this is a FIXTURE failure"
      tail -15 "$RUN_DIR/$name.fixture.log" | sed 's/^/      /'
      echo "| $name | FIXTURE FAILED | — | $((SECONDS - started)) |" >> "$SUMMARY"
      FAILED+=("$name (fixture)")
      continue
    fi
  fi

  if [[ -n "$PIN" ]]; then
    run_with_timeout "$log" env DRIVER_RUNNER=1 DRIVER_NOW="$PIN" node "$driver"
  else
    run_with_timeout "$log" env DRIVER_RUNNER=1 node "$driver"
  fi
  rc=$?
  secs=$((SECONDS - started))

  score="$(./check-driver-floors.sh --score "$log")"
  floor_note="" floor_rc=0
  if ((rc == 0)); then floor_note="$(./check-driver-floors.sh --verdict "$name" "$log")" || floor_rc=1; fi

  if ((rc == 0 && floor_rc != 0)); then
    printf '  ✗ CHECK TOTAL  %s  (%ss)\n      %s\n' "${score:-—}" "$secs" "$floor_note"
    echo "| $name | FAIL (check total: $floor_note) | ${score:-—} | $secs |" >> "$SUMMARY"
    FAILED+=("$name (check total)")
  elif ((rc == 0)); then
    printf '  ✓ PASS  %s  (%ss)\n' "${score:-—}" "$secs"
    if [[ -n "$floor_note" ]]; then
      echo "  ⚠ $floor_note"
      FLOOR_NOTES+=("$name: $floor_note")
    fi
    echo "| $name | PASS | ${score:-—} | $secs |" >> "$SUMMARY"
    PASSED=$((PASSED + 1))
    if [[ -n "$ONLY" && -n "$fixture" ]]; then
      teardown="${fixture%.sql}-teardown.sql"
      if [[ ! -f "$teardown" ]]; then
        TEARDOWN_FAILED="$teardown"
        echo "  ✗ no $teardown"
      elif psql_file "$teardown" > "$RUN_DIR/$name.teardown.log" 2>&1; then
        echo "  ↺ tore down $fixture (driver writes stay — only a reset undoes those)"
      else
        TEARDOWN_FAILED="$teardown"
        echo "  ✗ $teardown did not apply (log: $name.teardown.log)"
        tail -5 "$RUN_DIR/$name.teardown.log" | sed 's/^/      /'
      fi
    fi
  elif ((rc == 143 || rc == 137)); then
    printf '  ✗ TIMEOUT after %ss\n' "$TIMEOUT_SECS"
    tail -20 "$log" | sed 's/^/      /'
    echo "| $name | TIMEOUT | ${score:-—} | $secs |" >> "$SUMMARY"
    FAILED+=("$name (timeout)")
  else
    printf '  ✗ FAIL  %s  (exit %s, %ss)\n' "${score:-—}" "$rc" "$secs"
    tail -20 "$log" | sed 's/^/      /'
    echo "| $name | FAIL | ${score:-—} | $secs |" >> "$SUMMARY"
    FAILED+=("$name")
  fi
done

teardown_verdict() {
  [[ -n "$TEARDOWN_FAILED" ]] || return 0
  echo "✗ the driver passed, but $TEARDOWN_FAILED failed: its fixture may still be in the database."
  echo "  Usually the driver created a row the teardown does not name (features/driver-fixtures.md #2): delete that"
  echo "  row in the teardown too. To clear the database now: scripts/db-reset.sh"
  echo "logs + screenshots: $RUN_DIR"
  exit 4
}

echo
if ((${#FLOOR_NOTES[@]})); then
  echo "⚠ check totals above their floor:"; printf '    %s\n' "${FLOOR_NOTES[@]}"
  { echo; printf '⚠ %s\n' "${FLOOR_NOTES[@]}"; } >> "$SUMMARY"
fi
if [[ -z "$PIN" && "$(TZ=Asia/Singapore date +%F)" != "$START_SG_DATE" ]]; then
  echo "⚠ this real-clock run straddled SGT midnight ($START_SG_DATE → $(TZ=Asia/Singapore date +%F)): a red date check in a driver that ran across it is not a product verdict — re-run it --only (§7.374)."
  echo "⚠ straddled SGT midnight ($START_SG_DATE → $(TZ=Asia/Singapore date +%F)) — re-run any red date check --only (§7.374)" >> "$SUMMARY"
fi
if [[ -n "$PIN" ]]; then
  ((${#FAILED[@]})) && { echo "✗ failed:"; printf '    %s\n' "${FAILED[@]}"; }
  ((${#SKIPPED[@]})) && echo "– skipped (not pinnable): ${SKIPPED[*]}"
  echo "logs + screenshots: $RUN_DIR"
  echo "Pinned at $PIN: $PASSED passed (pinned), ${#SKIPPED[@]} skipped (not pinnable), ${#FAILED[@]} failed"
  ((${#FAILED[@]})) && exit 1
  teardown_verdict
  ((${#SKIPPED[@]})) && exit 3
  exit 0
fi
if ((${#FAILED[@]} == 0)); then
  teardown_verdict
  echo "✓ all ${#DRIVERS[@]} driver(s) passed"
  exit 0
fi
echo "✗ ${#FAILED[@]} of ${#DRIVERS[@]} driver(s) failed:"
printf '    %s\n' "${FAILED[@]}"
echo
echo "logs + screenshots: $RUN_DIR"
exit 1
