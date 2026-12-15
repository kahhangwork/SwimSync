# shellcheck shell=bash

PGTAP_RAW_CLOCK_RE="(^|[^a-z0-9_])now[[:space:]]*\([[:space:]]*\)|(^|[^a-z0-9_])current_date([^a-z0-9_]|$)|(^|[^a-z0-9_])current_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])current_time([^a-z0-9_]|$)|(^|[^a-z0-9_])localtimestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])clock_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])statement_timestamp([^a-z0-9_]|$)|(^|[^a-z0-9_])transaction_timestamp([^a-z0-9_]|$)|(^|[^>[:space:]])[[:space:]]*'(now|today)'"
PGTAP_SWS_ARITH_RE="session_window_start[[:space:]]*\([[:space:]]*\)[[:space:]]*[-+]|[-+][[:space:]]*session_window_start[[:space:]]*\("
PGTAP_NEEDS_PIN_RE="'[0-9]{4}-[0-9]{2}|today_sg|session_window_start|markable_floor|markable_window_start|app_today|app_now|${PGTAP_RAW_CLOCK_RE}"

PGTAP_PIN_RE="^SELECT set_config\('swimsync\.now', '([0-9]{4}-[0-9]{2}-[0-9]{2}) [0-9]{2}:[0-9]{2}(:[0-9]{2})?[+-][0-9]{2}(:?[0-9]{2})?', true\);$"
PGTAP_PLAN_RE="^SELECT (plan\([0-9]+\)|\* FROM no_plan\(\));$"

pgtap_clock_free() {
  grep -qE -- '^--[[:space:]]*clock-free:[[:space:]]*[^[:space:]]' "$1"
}

pgtap_clock_free_empty() {
  grep -qE -- '^--[[:space:]]*clock-free:[[:space:]]*$' "$1"
}

pgtap_needs_pin() {
  grep -qiE -- "$PGTAP_NEEDS_PIN_RE" <(sed 's/--.*$//' "$1")
}

pgtap_pin_errors() {
  local f=$1 begin sig n line date="" stage=pin nl pl
  begin=$(grep -m1 -nE '^BEGIN;[[:space:]]*$' "$f" | cut -d: -f1)
  if [[ -z "$begin" ]]; then
    echo "0: no 'BEGIN;' line"
    return 0
  fi
  sig=$(awk -v b="$begin" 'NR > b && $0 !~ /^[[:space:]]*(--.*)?$/ { sub(/[[:space:]]+$/, ""); print NR ":" $0; if (++k == 4) exit }' "$f")
  while IFS= read -r nl && [[ "$stage" != done ]]; do
    n=${nl%%:*}; line=${nl#*:}
    case "$stage" in
      pin)
        if [[ "$line" =~ $PGTAP_PIN_RE ]]; then
          date=${BASH_REMATCH[1]}; stage=ext
        else
          echo "$n: first statement after BEGIN is not the pin — want: SELECT set_config('swimsync.now', 'YYYY-MM-DD hh:mm+08', true);"
          stage=done
        fi ;;
      ext)
        if [[ "$line" == "CREATE EXTENSION IF NOT EXISTS pgtap;" ]]; then
          stage=plan
        elif [[ "$line" =~ $PGTAP_PLAN_RE ]]; then
          stage=assert
        else
          echo "$n: after the pin, want 'SELECT plan(N);' (optionally after CREATE EXTENSION IF NOT EXISTS pgtap;)"
          stage=done
        fi ;;
      plan)
        if [[ "$line" =~ $PGTAP_PLAN_RE ]]; then
          stage=assert
        else
          echo "$n: want 'SELECT plan(N);' here"
          stage=done
        fi ;;
      assert)
        pl="SELECT is(app_today(), '$date'::date, 'clock pinned');"
        if [[ "$line" != "$pl" ]]; then
          echo "$n: want exactly: $pl"
        fi
        stage=done ;;
    esac
  done <<< "$sig"
  [[ "$stage" == done ]] || echo "0: file ends before the pin header is complete"

  grep -nE "set_config[[:space:]]*\([[:space:]]*'swimsync\.now'" "$f" | while IFS= read -r nl; do
    n=${nl%%:*}; line=${nl#*:}
    line=$(sed -E 's/[[:space:]]+$//; s/^[[:space:]]+//' <<< "$line")
    [[ "$line" =~ ^-- ]] && continue
    [[ "$line" =~ $PGTAP_PIN_RE ]] || echo "$n: swimsync.now pin not in the exact form (offset, is_local true, one line)"
  done || true

  grep -vnE -- '-- clock: stamp' "$f" | sed -E 's/--.*$//' \
    | grep -iE -- "^[0-9]+:.*(${PGTAP_RAW_CLOCK_RE}|${PGTAP_SWS_ARITH_RE})" \
    | while IFS= read -r nl; do
        echo "${nl%%:*}: raw clock — read app_now()/app_today() or a literal, or mark the line '-- clock: stamp'"
      done || true
  return 0
}

pgtap_pinned() {
  [[ -z "$(pgtap_pin_errors "$1")" ]]
}
