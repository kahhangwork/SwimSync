#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP="$ROOT/SwimChapterApp"
FLOWS="$APP/.maestro"
PORT="${PHONE_PORT:-8181}"
MAC=127.0.0.1
LINK="?__expo_disable_fab=1&__expo_disable_auto_launch=1&__expo_disable_onboarding=1"
IPHONE="SwimSync phone tests"
PAYMENT="00020101021226380009SG.PAYNOW010100211+659123456703010520400005303702540588.005802SG5915Phone Test Swim6009Singapore62170113INV-2026-99416304DF19"
SDK_DIR="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
STUDIO_JAVA="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
export MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_CLI_ANALYSIS_NOTIFICATION_DISABLED=true
export PATH="$PATH:$HOME/.maestro/bin:$SDK_DIR/platform-tools:$SDK_DIR/emulator"

usage() {
  cat <<'USAGE'
usage: scripts/phone-tests.sh android|ios [--zone <time zone>] [--my-turn] [<flow>...]

Runs the flows in SwimChapterApp/.maestro (add-child, pay, coach-mark, coach-week) in Expo Go, on an Android emulator or its own iPhone simulator.
Adds one test school to the LOCAL database and deletes it at the end. Never resets the database.
Each flow starts with Expo Go wiped: its saved sign-ins and projects on that phone are lost.
  --zone      Sets the phone's time zone, such as Pacific/Auckland. another-day picks one where the date is not Singapore's now.
  --my-turn   Runs beside another database test. Say it only after agreeing with that session.
PHONE_AVD names the Android emulator to use. Without it, the one already running is used.

Exit: 0 passed, 1 a test failed, 2 refused and nothing ran.
USAGE
}
refuse() { echo "✗ $1" >&2; exit 2; }
zone_on_another_day() {
  local now="$1" z at same
  for z in Pacific/Pago_Pago Pacific/Kiritimati; do
    same=0
    for at in "$now" $((now + 3600)); do
      [[ "$(TZ=$z date -r "$at" +%F)" != "$(TZ=Asia/Singapore date -r "$at" +%F)" ]] || same=1
    done
    ((same)) || { echo "$z"; return; }
  done
  return 1
}
is_local() { [[ "$1" =~ ^http://(127\.0\.0\.1|localhost):54321/?$ ]]; }
adb_try() {
  local try
  for try in 1 2 3; do
    adb "$@" 2>"$OUT/adb.err" && return 0
    grep -q 'cannot connect to daemon' "$OUT/adb.err" || break
    sleep 1
  done
  cat "$OUT/adb.err" >&2
  return 1
}
emu() { adb_try -s "$device" "$@"; }
db() { docker exec -i supabase_db_SwimSync psql -X -q -tA -U postgres -d postgres -v ON_ERROR_STOP=1 "$@"; }

is_local "http://127.0.0.1:54321" || refuse "self-test: the local address was not recognised"
for url in "https://abc.supabase.co" "http://192.168.1.5:54321" "http://127.0.0.1.evil.sg:54321" ""; do
  ! is_local "$url" || refuse "self-test: '$url' passed as local"
done

if [[ "${PHONE_TESTS_LOCKED:-}" != 1 && ! " $* " =~ \ (-h|--help)\  ]]; then
  PHONE_TESTS_LOCKED=1 lockf -k -s -t 0 "$(cd "$ROOT" && cd "$(git rev-parse --git-common-dir)" && pwd)/swimsync-phone-tests.lock" "$0" "$@"
  rc=$?
  ((rc != 75)) || refuse "another phone test run is using the test school. Wait for it"
  exit "$rc"
fi

phone="" zone="" my_turn=0 flows=()
while (($#)); do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    android|ios) phone="$1"; shift ;;
    --zone) zone="${2:-}"; [[ "$zone" != another-day ]] || zone="$(zone_on_another_day "$(date +%s)")" || refuse "no time zone keeps another date for the next hour. Try again after midnight in Singapore"; [[ "$zone" =~ ^[A-Za-z_]+(/[A-Za-z_]+)*$ && -f "/usr/share/zoneinfo/$zone" ]] || refuse "--zone takes a name such as Pacific/Auckland"; shift 2 ;;
    --my-turn) my_turn=1; shift ;;
    *) [[ "$1" =~ ^[a-z-]+$ && -f "$FLOWS/$1.yaml" ]] || { usage >&2; exit 2; }; flows+=("$1"); shift ;;
  esac
done
[[ -n "$phone" ]] || { usage >&2; exit 2; }
((${#flows[@]})) || flows=(add-child pay coach-mark coach-week)

url="$(sed -n 's/^EXPO_PUBLIC_SUPABASE_URL=//p' "$APP/.env" 2>/dev/null | tail -1)"
is_local "$url" || refuse "SwimChapterApp/.env does not point at the local database, so nothing ran"
[[ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" ]] || is_local "$EXPO_PUBLIC_SUPABASE_URL" || refuse "EXPO_PUBLIC_SUPABASE_URL is set to another database"
for f in "$APP"/.env.*; do
  [[ ! -f "$f" || "$f" == *.example ]] || ! grep -q '^EXPO_PUBLIC_SUPABASE_URL=' "$f" || refuse "$(basename "$f") can replace the address in .env. Move it away first"
done
[[ "$(db -c "SELECT EXISTS (SELECT FROM private.clock_override_enabled)" 2>/dev/null)" == t ]] || refuse "the local database is not running, or is not the seeded one"
! grep -q '/overnight-[^/]*$' <<<"$(git -C "$ROOT" worktree list --porcelain | grep '^worktree ')" ||
  refuse "the overnight loop has the database until scripts/overnight.sh --morning"
! pgrep -f 'supabase db reset|db-reset\.sh' >/dev/null || refuse "the database is being reset. Try again when it is done"
busy="$(pgrep -f 'run-all-drivers\.sh|node [^ ]*verify-[a-z0-9-]+\.mjs|supabase test db|deno test' | tr '\n' ' ')"
[[ -z "$busy" ]] || ((my_turn)) || refuse "other tests are using the local database (process $busy). Wait, or agree with that session and add --my-turn"

[[ "$(node -p 'process.versions.node.split(".")[0]')" =~ ^(22|24|26)$ ]] || refuse "Expo needs Node 22, 24 or 26, and this is $(node -v)"
command -v maestro >/dev/null || refuse "Maestro is not installed: https://docs.maestro.dev"
[[ -n "${JAVA_HOME:-}" || ! -d "$STUDIO_JAVA" ]] || export JAVA_HOME="$STUDIO_JAVA"
! lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null || refuse "something already listens on :$PORT. Stop it, or set PHONE_PORT"

OUT="$(mktemp -d "$(dirname "${TMPDIR:-/tmp}/x")/phone-tests.XXXXXX")"
expo="" started="" device="" old_zone="" go="" added="" photos_before="" emulator_pid=""
[[ "$(TZ=Asia/Singapore date +%z)" == "+0800" ]] || { echo "✗ TZ=Asia/Singapore is not +0800 here — install tzdata" >&2; exit 2; }
[[ "$(db -c "SELECT app_today()")" == "$(TZ=Asia/Singapore date +%F)" ]] || refuse "the database is set to another date, and the phone is not. Wait for the test that changed it"
sg_day() { TZ=Asia/Singapore LC_ALL=C date "$@"; }
[[ "$(sg_day +%H%M)" < 2340 ]] || refuse "the date in Singapore changes during this run. Try again after midnight"
TODAY="$(sg_day '+%A %-d %b')" WEEK_DAY="$(sg_day '+%a %-d')" YESTERDAY="$(sg_day -v-1d +%A)"
OPENS_ON=$(($(TZ=Asia/Singapore date +%Y) - 6))
BORN=$((OPENS_ON - 1))
finish() {
  local rc=$?
  trap - EXIT INT TERM
  [[ -z "$expo" ]] || { pkill -P "$expo" 2>/dev/null; kill "$expo" 2>/dev/null; }
  local left=0
  [[ -z "$added" ]] || left="$(db <"$FLOWS/data/teardown.sql" | tail -1)"
  [[ "$left" == 0 ]] || { echo "✗ the test school was not deleted: run SwimChapterApp/.maestro/data/teardown.sql" >&2; rc=1; }
  if [[ "$phone" == android && -n "$device" ]]; then
    [[ -z "$old_zone" ]] || emu shell cmd alarm set-timezone "$old_zone" >/dev/null
    if [[ -n "$started" ]]; then
      emu emu kill >/dev/null 2>&1
      for ((i = 0; i < 10; i++)); do kill -0 "$emulator_pid" 2>/dev/null || break; sleep 1; done
      ((i < 10)) || kill -9 "$emulator_pid" 2>/dev/null
    fi
  elif [[ -n "$started" ]]; then
    xcrun simctl shutdown "$device"
  fi
  echo "Pictures and logs: $OUT"
  exit "$rc"
}
trap finish EXIT
trap "exit 130" INT
trap "exit 143" TERM

use_android() {
  MAC=10.0.2.2
  local running
  for running in $(adb_try devices | awk '/^emulator-[0-9]+\tdevice$/ { print $1 }'); do
    [[ -n "${PHONE_AVD:-}" && "$(adb_try -s "$running" emu avd name | head -1 | tr -d '\r')" != "$PHONE_AVD" ]] || { device="$running"; break; }
  done
  if [[ -z "$device" ]]; then
    local avd known
    known="$(emulator -list-avds | grep -E '^[A-Za-z0-9_.-]+$')"
    avd="${PHONE_AVD:-$(head -1 <<<"$known")}"
    [[ -n "$avd" ]] && grep -qxF "$avd" <<<"$known" || refuse "no Android emulator is called '$avd'. Make one in Android Studio"
    ! lsof -nP -iTCP:5580 -sTCP:LISTEN >/dev/null || refuse "another emulator is on port 5580. Close it, or name it in PHONE_AVD"
    emulator -avd "$avd" -port 5580 -no-snapshot-save -no-boot-anim -crash-report-mode never >"$OUT/emulator.log" 2>&1 &
    emulator_pid=$!
    started=1
    device="emulator-5580"
    for ((i = 0; i < 90; i++)); do
      kill -0 "$emulator_pid" 2>/dev/null || { started="" device=""; refuse "the emulator stopped: $OUT/emulator.log"; }
      [[ "$(emu shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" == 1 ]] && break
      sleep 2
    done
    ((i < 90)) || refuse "the emulator did not start in 3 minutes"
  fi
  if [[ "$(emu shell dumpsys package host.exp.exponent | sed -n 's/^ *versionName=//p' | head -1)" != "$sdk".* ]]; then
    go="$(find "$HOME/.expo/android-apk-cache" -maxdepth 1 -name "Expo-Go-$sdk.*.apk" 2>/dev/null | sort -V | tail -1)"
    [[ -n "$go" ]] || refuse "Expo Go for SDK $sdk is not on this Mac. Run 'npx expo start --android' in SwimChapterApp once"
    emu uninstall host.exp.exponent >/dev/null 2>&1
    emu install "$go" >/dev/null || refuse "Expo Go could not be installed on $device"
  fi
  if [[ -n "$zone" ]]; then
    old_zone="$(emu shell getprop persist.sys.timezone | tr -d '\r')"
    emu shell cmd alarm set-timezone "$zone" >/dev/null
    [[ "$(emu shell getprop persist.sys.timezone | tr -d '\r')" == "$zone" ]] || refuse "the emulator did not take the time zone $zone"
  fi
}

use_ios() {
  device="$(xcrun simctl list devices available | sed -nE "s/^ *$IPHONE \(([0-9A-F-]{36})\).*/\1/p" | head -1)"
  [[ -n "$device" ]] || device="$(xcrun simctl create "$IPHONE" "iPhone 17" 2>/dev/null)"
  [[ -n "$device" ]] || refuse "no iPhone simulator could be made. Run 'xcodebuild -downloadPlatform iOS' once"
  local data="$HOME/Library/Developer/CoreSimulator/Devices/$device/data"
  local settings="$data/Containers/Shared/SystemGroup/systemgroup.com.apple.configurationprofiles/Library/ConfigurationProfiles/UserSettings.plist"
  local links="$data/Library/Preferences/com.apple.launchservices.schemeapproval.plist"
  if [[ ! -f "$settings" ]]; then xcrun simctl boot "$device" 2>/dev/null; xcrun simctl bootstatus "$device" >/dev/null; fi
  xcrun simctl shutdown "$device" 2>/dev/null
  plutil -replace restrictedBool.allowPasswordAutoFill.value -bool NO "$settings" || refuse "the simulator's password setting could not be changed"
  [[ -f "$links" ]] || plutil -create binary1 "$links"
  /usr/libexec/PlistBuddy -c "Delete :com.apple.CoreSimulator.CoreSimulatorBridge-->exp" "$links" >/dev/null 2>&1
  /usr/libexec/PlistBuddy -c "Add :com.apple.CoreSimulator.CoreSimulatorBridge-->exp string host.exp.Exponent" "$links" || refuse "the simulator would ask before opening the app"
  started=1
  xcrun simctl boot "$device" && xcrun simctl bootstatus "$device" >/dev/null
  go="$(find "$HOME/.expo/ios-simulator-app-cache" -maxdepth 1 -name "Expo-Go-$sdk.*" 2>/dev/null | sort -V | tail -1)"
  [[ -n "$go" ]] || refuse "Expo Go for SDK $sdk is not on this Mac. Run 'npx expo start --ios' in SwimChapterApp once"
}

reaches_this_mac() { [[ "$(emu shell "toybox nc -w 2 $MAC $PORT </dev/null && echo open" | tr -d '\r')" == *open* ]]; }
has_internet() { emu shell dumpsys connectivity | tr -d '\r' | grep -E 'NetworkAgentInfo.*VALIDATED' >/dev/null; }

open_app() {
  local keep="${1:-}"
  if [[ "$phone" == android ]]; then
    if [[ -n "$keep" ]]; then emu shell am force-stop host.exp.exponent || return 1; else emu shell pm clear host.exp.exponent >/dev/null; fi
    emu shell "am start -a android.intent.action.VIEW -d 'exp://$MAC:$PORT$LINK' host.exp.exponent" >/dev/null
  else
    if [[ -n "$keep" ]]; then
      xcrun simctl terminate "$device" host.exp.Exponent || return 1
    else
      xcrun simctl uninstall "$device" host.exp.Exponent 2>/dev/null
      xcrun simctl install "$device" "$go"
    fi
    if [[ -n "$zone" ]]; then export SIMCTL_CHILD_TZ="$zone"; fi
    local pid
    pid="$(xcrun simctl launch "$device" host.exp.Exponent | sed -n 's/^host.exp.Exponent: //p')"
    [[ -z "$zone" ]] || ps eww -o command= -p "$pid" | grep -F " TZ=$zone " >/dev/null || refuse "the iPhone app did not take the time zone $zone"
    xcrun simctl openurl "$device" "exp://$MAC:$PORT$LINK"
  fi
}

photos() {
  if [[ "$phone" == android ]]; then
    local listed
    listed="$(emu shell "ls /sdcard/*/INV-2026-9941*.png 2>/dev/null; echo listed" | tr -d '\r')"
    [[ "$listed" == *listed ]] || return 1
    grep '/' <<<"$listed" | sort
    return 0
  else
    find "$HOME/Library/Developer/CoreSimulator/Devices/$device/data/Media/DCIM" -iname '*.png' 2>/dev/null | sort
    return 0
  fi
}

saved_photo() {
  local new
  local now
  now="$(photos)" || return 1
  new="$(comm -13 <(printf '%s\n' "$photos_before") <(printf '%s\n' "$now"))"
  [[ -n "$new" && "$(wc -l <<<"$new")" -eq 1 ]] || return 1
  if [[ "$phone" == android ]]; then
    emu pull "$new" "$OUT/photo.png" >/dev/null && emu shell "rm '$new'"
  else
    cp "$new" "$OUT/photo.png"
  fi
}

run_flow() {
  maestro --device "$device" test -e "OPENS_ON=$OPENS_ON" -e "BORN=$BORN" -e "TODAY=$TODAY" -e "WEEK_DAY=$WEEK_DAY" -e "YESTERDAY=$YESTERDAY" \
    --test-output-dir "$OUT/$1" "$FLOWS/$2.yaml" >>"$OUT/$1.log" 2>&1
}

check_result() {
  case "$1" in
    add-child)
      local born
      born="$(db -c "SELECT date_of_birth FROM students WHERE full_name = 'Robin Phone' AND tenant_id = 'a10e0000-0000-0000-7000-000000000001'")"
      [[ "$born" == "$BORN-03-14" ]] || { echo "  ✗ picked 14 Mar $BORN, saved '${born:-nothing}'"; return 1; }
      echo "  ✓ picked 14 Mar $BORN, saved $born" ;;
    pay)
      saved_photo || { echo "  ✗ one new QR was expected in the phone's photos"; return 1; }
      local picture text
      cp "$(find "$OUT/pay" -name pay.png | head -1)" "$OUT/screen.png" || return 1
      for picture in screen photo; do
        text="$(swift "$ROOT/scripts/lib/read-qr.swift" "$OUT/$picture.png")"
        [[ "$text" == "$PAYMENT" ]] || { echo "  ✗ the QR in $picture.png reads '${text:-nothing}'"; return 1; }
      done
      echo "  ✓ the QR on the screen and in the photos both scan: S\$88.00, INV-2026-9941" ;;
    coach-mark)
      local marks want
      marks="$(db -c "SELECT string_agg(s.full_name || ' ' || a.status || ' ' || l.session_date, ', ' ORDER BY s.full_name)
        FROM attendance a JOIN students s ON s.id = a.student_id JOIN lesson_sessions l ON l.id = a.lesson_session_id
       WHERE s.tenant_id = 'a10e0000-0000-0000-7000-000000000001'")"
      want="Kim Phone absent $(sg_day -v-1d +%F), Lee Phone present $(sg_day -v-1d +%F)"
      [[ "$marks" == "$want" ]] || { echo "  ✗ wanted '$want', saved '${marks:-nothing}'"; return 1; }
      echo "  ✓ saved $marks"
      open_app keep || { echo "  ✗ the app could not be closed"; return 1; }
      run_flow coach-mark parts/signed-in || { echo "  ✗ closed and opened again, the app did not keep the coach signed in"; return 1; }
      echo "  ✓ still signed in after the app was closed and opened again" ;;
    coach-week)
      open_app keep || { echo "  ✗ the app could not be closed"; return 1; }
      run_flow coach-week parts/signed-out || { echo "  ✗ closed and opened again, the app did not ask the coach to sign in"; return 1; }
      echo "  ✓ still signed out after the app was closed and opened again" ;;
  esac
}

sdk="$(sed -nE 's/.*"expo": "[~^]?([0-9]+)\..*/\1/p' "$APP/package.json")"
"use_$phone"
(cd "$APP" && EXPO_PUBLIC_SUPABASE_URL="http://$MAC:54321" REACT_NATIVE_PACKAGER_HOSTNAME="$MAC" exec npx expo start --port "$PORT" --localhost </dev/null >"$OUT/expo.log" 2>&1) &
expo=$!
for ((i = 0; i < 60; i++)); do curl -sf "http://127.0.0.1:$PORT/status" >/dev/null && break; sleep 1; done
curl -sf "http://127.0.0.1:$PORT/status" >/dev/null || refuse "Expo did not start: $OUT/expo.log"
if [[ "$phone" == android ]]; then
  for ((i = 0; i < 30; i++)); do has_internet && break; sleep 1; done
  for ((i = 0; i < 30; i++)); do reaches_this_mac && break; sleep 1; done
  ((i < 30)) || refuse "the emulator cannot reach this Mac on port $PORT"
fi
added=1
db <"$FLOWS/data/teardown.sql" >/dev/null && db <"$FLOWS/data/family.sql" || refuse "the test school could not be added"

failed=0
for flow in "${flows[@]}"; do
  echo "$phone${zone:+ in $zone}: $flow"
  photos_before="$(photos)" || { echo "  ✗ the phone's photos could not be listed"; failed=1; continue; }
  open_app
  if run_flow "$flow" "$flow" && check_result "$flow"; then
    echo "  ✓ passed"
  else
    grep -E 'FAILED|not found' "$OUT/$flow.log" | head -5 | sed 's/^/  /'
    failed=1
  fi
done
exit "$failed"
