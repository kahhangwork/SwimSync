#!/usr/bin/env bash

set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../../../.. && pwd)"

OWN_LITERAL=(verify-edit-child.mjs verify-student-identity.mjs verify-tz-saturday.mjs)

SQL_RE="(^|[^a-z0-9_])now[[:space:]]*\([[:space:]]*\)|(^|[^a-z0-9_])current_date([^a-z0-9_]|$)|(^|[^a-z0-9_])current_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])current_time([^a-z0-9_]|$)|(^|[^a-z0-9_])localtimestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])clock_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])statement_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])transaction_timestamp([^a-z0-9_]|$)|'now'|'today'"
P1_RE='new[[:space:]]+Date[[:space:]]*\([[:space:]]*\)'
P2_RE='Date\.now[[:space:]]*\('
P3_RE='clock\.install|setFixedTime|setSystemTime'
L_RE="chromium\.launch[[:space:]]*\(|(from|import|require)[[:space:]]*\(?[[:space:]]*[\"']playwright"
MARK_RE='^// clock: (pinnable|own-literal)$'
OPT_MJS='(//|/\*) clock-real:[[:space:]]*[^[:space:]*]'
OPT_SQL='-- clock-real:[[:space:]]*[^[:space:]]'
API_TABLE='clock_api_pin_enabled'
R2_RE="insert[[:space:]]+into[[:space:]]+(\"?private\"?[[:space:]]*\.[[:space:]]*)?\"?$API_TABLE"
R3_ALTER_RE='alter[[:space:]]+(database|role|user|system)[^;]*swimsync\.now'
R3_GRANT_RE='on[[:space:]]+parameter[^;]*swimsync\.now'
R3_SETCFG_RE="set_config[[:space:]]*\([[:space:]]*'swimsync\.now'"

st() {
  local want=$1 re=$2 fl=$3 probe=$4 got=miss
  if grep -q $fl -- "$re" <<< "$probe"; then got=hit; fi
  [[ $got == "$want" ]] || { echo "✗ check-driver-clock self-test: want $want, got $got — /$re/ on: $probe" >&2; exit 2; }
}
for p in "now()" "NOW ( )" "current_date" "Current_Timestamp" "CURRENT_TIME" "localtimestamp" \
         "clock_timestamp()" "statement_timestamp()" "transaction_timestamp()" "'now'" "'TODAY'"; do
  st hit "$SQL_RE" -iE "x := $p;"
done
for p in "app_now()" "app_today()" "snow()" "current_dates" "updated_at" "nowSg()"; do st miss "$SQL_RE" -iE "x := $p;"; done
st hit "$P1_RE" -E "const d = new Date();";      st hit "$P1_RE" -E "x(new Date( ))"
st miss "$P1_RE" -E "new Date(PIN_MS)";          st miss "$P1_RE" -E 'new Date(`${iso}T00:00:00Z`)'
st hit "$P2_RE" -E "const t = Date.now();";      st miss "$P2_RE" -E "nowSg().getTime()"
st hit "$P3_RE" -E "await ctx.clock.install({ time });"
st hit "$P3_RE" -E "await c.clock.setFixedTime(1)"; st hit "$P3_RE" -E "await c.clock.setSystemTime(1)"
st miss "$P3_RE" -E "await pinBrowser(ctx)"
st hit "$L_RE" -E "const b = await chromium.launch({ headless });"
st hit "$L_RE" -E 'import { chromium } from "playwright-core";'
st hit "$L_RE" -E "const pw = require('playwright');"; st hit "$L_RE" -E 'await import("playwright")'
st miss "$L_RE" -E 'import { launch } from "./lib.mjs";'
st hit "$MARK_RE" -E "// clock: pinnable";       st hit "$MARK_RE" -E "// clock: own-literal"
for p in "// clock: pinable" "// clock: pinnable " "//clock: pinnable" " // clock: pinnable" "// Clock: pinnable"; do
  st miss "$MARK_RE" -E "$p"
done
st hit "$OPT_MJS" -E "x(new Date()); // clock-real: elapsed timing"; st miss "$OPT_MJS" -E "x; // clock-real:"
st hit "$OPT_MJS" -E "  now(), now(), '', '') /* clock-real: auth.users stamps are real time */"; st miss "$OPT_MJS" -E "x /* clock-real: */"
st hit "$R2_RE" -iE "INSERT INTO private.clock_api_pin_enabled VALUES (true);"
st hit "$R2_RE" -iE 'insert  into "private"."clock_api_pin_enabled" values (true)'
st miss "$R2_RE" -iE "DELETE FROM private.clock_api_pin_enabled;"
st hit "$R3_ALTER_RE" -iE "ALTER DATABASE postgres SET swimsync.now = '2026-01-01T00:00:00Z';"
st hit "$R3_ALTER_RE" -iE "alter role authenticator set swimsync.now to 'x'"
st hit "$R3_GRANT_RE" -iE "GRANT SET ON PARAMETER swimsync.now TO postgres;"
st hit "$R3_SETCFG_RE" -iE "SELECT set_config('swimsync.now', '2026-09-15 10:00+08', true);"

in_list() { local x=$1; shift; local e; for e in "$@"; do [[ $e == "$x" ]] && return 0; done; return 1; }
FAIL=""
flag() { FAIL+="    [$1] $2"$'\n'; }
mjs_hits() {
  grep -n '' -- "$1" | grep -E -- "^[0-9]+:.*($2)" \
    | grep -vE '^[0-9]+:[[:space:]]*(//|\*|/\*)' | grep -vE -- "$OPT_MJS" || true
}
mjs_sql_hits() {
  grep -n '' -- "$1" | sed -E 's/Date\.now[[:space:]]*\([[:space:]]*\)//g' | grep -iE -- "^[0-9]+:.*($SQL_RE)" \
    | grep -vE '^[0-9]+:[[:space:]]*(//|\*|/\*)' | grep -vE -- "$OPT_MJS" || true
}
sql_hits() {
  grep -vnE -- "$OPT_SQL" "$1" | sed -E 's/--.*$//' | grep -iE -- "^[0-9]+:.*($SQL_RE)" || true
}
report() {
  local l
  while IFS= read -r l; do
    if [[ -n $l ]]; then flag "$1" "$2:${l%%:*}: $(sed -E 's/^[0-9]+:[[:space:]]*//' <<< "$l" | cut -c1-100)"; fi
  done <<< "$3"
}
check_pinnable_rules() {
  report P1 "$1" "$(mjs_hits "$1" "$P1_RE")"
  report P2 "$1" "$(mjs_hits "$1" "$P2_RE")"
  report P3 "$1" "$(mjs_hits "$1" "$P3_RE")"
  report P4 "$1" "$(mjs_sql_hits "$1")"
}
marker_of() {
  local m n
  m=$(head -n 40 -- "$1" | grep -E -- "$MARK_RE" || true)
  n=$(grep -c . <<< "$m" || true)
  if ((n == 0)); then echo none; elif ((n > 1)); then echo many; else echo "${m#// clock: }"; fi
}

shopt -s nullglob
DRIVERS=(verify-*.mjs)
FIXTURES=(fixtures-*.sql)
shopt -u nullglob
((${#DRIVERS[@]} >= 73)) || { echo "✗ scanned ${#DRIVERS[@]} drivers (need ≥73) — the check is broken" >&2; exit 2; }
((${#FIXTURES[@]} > 0)) || { echo "✗ scanned 0 fixtures — the check is broken" >&2; exit 2; }
for t in _TEMPLATE.mjs _TEMPLATE-fixture.sql; do
  [[ -f $t ]] || { echo "✗ $t is missing — the template a new driver copies must exist" >&2; exit 2; }
done

NP=0; NO=0
for f in "${DRIVERS[@]}"; do
  m=$(marker_of "$f")
  case $m in
    none) flag M "$f has no clock marker — add '// clock: pinnable' in its first 40 lines (see _TEMPLATE.mjs)"; continue ;;
    many) flag M "$f has more than one clock marker"; continue ;;
    own-literal)
      NO=$((NO + 1))
      in_list "$f" "${OWN_LITERAL[@]}" \
        || flag O "$f is 'own-literal', a closed list of ${#OWN_LITERAL[@]} (${OWN_LITERAL[*]}) — make it pinnable" ;;
    pinnable)
      NP=$((NP + 1))
      check_pinnable_rules "$f" ;;
  esac
  report L "$f" "$(mjs_hits "$f" "$L_RE")"
done

[[ $(marker_of _TEMPLATE.mjs) == pinnable ]] || flag M "_TEMPLATE.mjs must carry exactly '// clock: pinnable'"
check_pinnable_rules _TEMPLATE.mjs
report L _TEMPLATE.mjs "$(mjs_hits _TEMPLATE.mjs "$L_RE")"

for f in "${FIXTURES[@]}" _TEMPLATE-fixture.sql; do
  report F "$f" "$(sql_hits "$f")"
done

code_lines() {
  if [[ $1 == *.sql ]]; then grep -n '' -- "$1" | sed -E 's/--.*$//' || true
  else grep -n '' -- "$1" | grep -vE '^[0-9]+:[[:space:]]*#' || true; fi
}
REACH=("$ROOT"/supabase/migrations/*.sql "$ROOT"/supabase/seed.sql)
while IFS= read -r f; do REACH+=("$f"); done < <(find "$ROOT/scripts" -type f | sort)
((${#REACH[@]} >= 100)) || { echo "✗ prod-reach scan saw ${#REACH[@]} files (need ≥100) — the check is broken" >&2; exit 2; }
NMIG=0
for f in "${REACH[@]}"; do
  rel=${f#"$ROOT"/}
  grep -qiE -- "$API_TABLE|swimsync\.now" "$f" || continue
  if grep -q -- "$API_TABLE" "$f"; then
    if [[ $rel =~ ^supabase/migrations/[0-9]{14}_api_clock_pin\.sql$ ]]; then NMIG=$((NMIG + 1))
    elif [[ $rel != scripts/clock-unpin.sh ]]; then
      flag R1 "$rel names $API_TABLE — only the api_clock_pin migration and scripts/clock-unpin.sh may"
    fi
  fi
  c=$(code_lines "$f")
  report R2 "$rel" "$(grep -iE -- "^[0-9]+:.*$R2_RE" <<< "$c" || true)"
  report R3 "$rel" "$(grep -iE -- "^[0-9]+:.*$R3_GRANT_RE" <<< "$c" || true)"
  a=$(grep -iE -- "^[0-9]+:.*$R3_ALTER_RE" <<< "$c" || true)
  [[ $rel == scripts/clock-unpin.sh ]] && a=$(grep -viE -- 'reset[[:space:]]+swimsync\.now' <<< "$a" || true)
  report R3 "$rel" "$a"
  [[ $rel == scripts/* ]] || report R3 "$rel" "$(grep -iE -- "^[0-9]+:.*$R3_SETCFG_RE" <<< "$c" || true)"
done
((NMIG <= 1)) || flag R1 "$NMIG migrations named *_api_clock_pin.sql name $API_TABLE — there is exactly one"

echo "scanned ${#DRIVERS[@]} drivers ($NP pinnable, $NO own-literal), ${#FIXTURES[@]} fixtures, ${#REACH[@]} prod-reach files"

if [[ -n $FAIL ]]; then
  echo "✗ a UI driver or fixture reads the clock outside the pinnable path:"
  printf '%s' "$FAIL"
  cat <<'MSG'

A driver reads "now" only through lib.mjs, so `run-all-drivers.sh --now` can pin it:
  // clock: pinnable
  import { launch, nowSg, todaySg, addDaysIso, sql } from "./lib.mjs";
  const today = todaySg();                                   // not new Date()
  const n = sql("SELECT count(*) FROM … WHERE d >= app_today()");  // not now() / CURRENT_DATE
A fixture derives every date from app_now() / app_today().
Copy drivers/_TEMPLATE.mjs. A line that must read the REAL clock (elapsed timing, a
REAL-TIME window) ends with  // clock-real: <why>  /  -- clock-real: <why>
MSG
  exit 1
fi

echo "✓ every UI driver and fixture reads the clock through the pinnable path (lib.mjs / app_now)"
