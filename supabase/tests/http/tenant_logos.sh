#!/usr/bin/env bash
set -euo pipefail

ENV="$(supabase status -o env 2>/dev/null)"
val() { printf '%s\n' "$ENV" | grep "^$1=" | cut -d'"' -f2; }
API="$(val API_URL)"; ANON="$(val ANON_KEY)"; SRK="$(val SERVICE_ROLE_KEY)"
DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
[ -n "$API" ] && [ -n "$ANON" ] && [ -n "$SRK" ] && [ -n "$DB_CONTAINER" ] \
  || { echo "tenant_logos: no running local stack"; exit 1; }
sql() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$1"; }

MINE="$(sql "SELECT tenant_id FROM profiles WHERE email = 'coach@swimsync.test';")"
[ -n "$MINE" ] || { echo "tenant_logos: the seed admin is missing"; exit 1; }
[ "$(sql "SELECT count(*) FROM storage.objects WHERE bucket_id = 'tenant-logos';")" = 0 ] \
  || { echo "tenant_logos: a logo is already stored on this stack, so this test would overwrite it"; exit 1; }

OTHER="$(sql "SELECT gen_random_uuid();")"
sql "INSERT INTO tenants (id, slug, display_name, join_code) VALUES ('$OTHER', 'logo-$OTHER', 'Logo Other', 'SWIM-LGO9');" >/dev/null
WORK="$(mktemp -d)"
cleanup() {
  for path in "$MINE/logo" "$MINE/other" "$OTHER/logo"; do
    curl -s -o /dev/null -X DELETE "$API/storage/v1/object/tenant-logos/$path" -H "apikey: $SRK" -H "Authorization: Bearer $SRK" || true
  done
  sql "DELETE FROM tenants WHERE id = '$OTHER';" >/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT

printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' | base64 --decode >"$WORK/uploads.png"
{ cat "$WORK/uploads.png"; printf 'second'; } >"$WORK/replaces.png"
head -c 2097152 /dev/zero >"$WORK/big.png"
printf '<svg xmlns="http://www.w3.org/2000/svg"/>' >"$WORK/logo.svg"

TOKEN="$(curl -s -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' \
  -d '{"email":"coach@swimsync.test","password":"password123"}' | sed -E 's/.*"access_token":"([^"]+)".*/\1/')"
[ "${#TOKEN}" -gt 100 ] || { echo "tenant_logos: the seed admin could not sign in"; exit 1; }

FAIL=0
pass() { echo "ok - $1"; }
fail() { echo "not ok - $1"; FAIL=1; }
stored() { sql "SELECT count(*) FROM storage.objects WHERE bucket_id = 'tenant-logos';"; }
put() {
  curl -s -o "$WORK/reply" -w '%{http_code}' -X POST "$API/storage/v1/object/tenant-logos/$1" \
    -H "apikey: $ANON" -H "Authorization: Bearer $2" -H "Content-Type: $3" -H 'x-upsert: true' --data-binary "@$4"
}
refused() {
  local code; code="$(put "$2" "$3" "$4" "$5")"
  if [[ "$code" == 4* ]] && [ "$(stored)" = 0 ]; then pass "refused: $1"; else fail "not refused: $1: HTTP $code, $(stored) stored, $(cat "$WORK/reply")"; fi
}

refused "a 2 MB file" "$MINE/logo" "$TOKEN" image/png "$WORK/big.png"
refused "an SVG" "$MINE/logo" "$TOKEN" image/svg+xml "$WORK/logo.svg"
refused "another school's folder" "$OTHER/logo" "$TOKEN" image/png "$WORK/uploads.png"
refused "a second file name" "$MINE/other" "$TOKEN" image/png "$WORK/uploads.png"
refused "someone signed out" "$MINE/logo" "$ANON" image/png "$WORK/uploads.png"

for word in uploads replaces; do
  code="$(put "$MINE/logo" "$TOKEN" image/png "$WORK/$word.png")"
  [ "$code" = 200 ] && [ "$(stored)" = 1 ] && pass "an owner $word the logo" || fail "an owner $word the logo: HTTP $code $(cat "$WORK/reply")"
done
read -r code type <<<"$(curl -s -o "$WORK/back" -w '%{http_code} %{content_type}' "$API/storage/v1/object/public/tenant-logos/$MINE/logo")"
[ "$code" = 200 ] && [ "$type" = image/png ] && cmp -s "$WORK/back" "$WORK/replaces.png" \
  && pass "an email shows the newest logo without signing in" || fail "public read: HTTP $code $type"
code="$(curl -s -o "$WORK/reply" -w '%{http_code}' -X DELETE "$API/storage/v1/object/tenant-logos/$MINE/logo" -H "apikey: $ANON" -H "Authorization: Bearer $TOKEN")"
[ "$code" = 200 ] && [ "$(stored)" = 0 ] && pass "an owner removes it" || fail "remove: HTTP $code $(cat "$WORK/reply")"

exit "$FAIL"
