#!/usr/bin/env bash
set -euo pipefail

ENV="$(supabase status -o env 2>/dev/null)"
val() { printf '%s\n' "$ENV" | grep "^$1=" | cut -d'"' -f2; }
API="$(val API_URL)"; ANON="$(val ANON_KEY)"; SRK="$(val SERVICE_ROLE_KEY)"
DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
[ -n "$API" ] && [ -n "$ANON" ] && [ -n "$SRK" ] && [ -n "$DB_CONTAINER" ] \
  || { echo "signup_trust: no running local stack"; exit 1; }

sql() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$1"; }
RUN="st$$"
TENANT="$(sql "SELECT id FROM tenants ORDER BY created_at LIMIT 1;")"
[ -n "$TENANT" ] || { echo "signup_trust: no tenant to target (seed missing?)"; exit 1; }
OTHER="$(sql "SELECT gen_random_uuid();")"

cleanup() {
  sql "ALTER TABLE private.privacy_records DROP CONSTRAINT IF EXISTS signup_trust_refuse;" >/dev/null || true
  sql "DELETE FROM auth.users WHERE email LIKE 'signup-trust-${RUN}-%@test.local';" >/dev/null || true
  sql "DELETE FROM staff_invitations WHERE email LIKE 'signup-trust-${RUN}-%@test.local';" >/dev/null || true
  sql "DELETE FROM audit_log WHERE tenant_id = '$OTHER';" >/dev/null || true
  sql "DELETE FROM tenants WHERE id = '$OTHER';" >/dev/null || true
}
trap cleanup EXIT
sql "INSERT INTO tenants (id, slug, display_name, join_code)
     VALUES ('$OTHER', 'signup-trust-$RUN', 'Signup Trust Other', 'TRUST-$RUN');" >/dev/null

FAIL=0
pass() { echo "ok - $1"; }
fail() { echo "not ok - $1"; FAIL=1; }
role_of() { sql "SELECT COALESCE((SELECT role::text FROM profiles WHERE email = 'signup-trust-${RUN}-$1@test.local'), 'none');"; }
signup() {
  curl -s -o /dev/null -w '%{http_code}' -X POST "$API/auth/v1/signup" \
    -H "apikey: $ANON" -H 'Content-Type: application/json' \
    -d "{\"email\":\"signup-trust-${RUN}-$1@test.local\",\"password\":\"Trust-123456\",\"data\":$2}"
}
admin_invite() {
  curl -s -o /dev/null -w '%{http_code}' -X POST "$API/auth/v1/admin/generate_link" \
    -H "apikey: $SRK" -H "Authorization: Bearer $SRK" -H 'Content-Type: application/json' \
    -d "{\"type\":\"invite\",\"email\":\"signup-trust-${RUN}-$1@test.local\",\"data\":$2}"
}

signup pa '{"role":"platform_admin"}' >/dev/null
[ "$(role_of pa)" = none ] && pass "public signUp cannot become platform_admin" \
  || fail "public signUp became $(role_of pa) from role=platform_admin"

signup ta "{\"role\":\"tenant_admin\",\"tenant_id\":\"$TENANT\"}" >/dev/null
[ "$(role_of ta)" = none ] && pass "public signUp cannot become tenant_admin" \
  || fail "public signUp became $(role_of ta) from role=tenant_admin"

signup co "{\"role\":\"coach\",\"tenant_id\":\"$TENANT\",\"invitation_nonce\":\"$(printf '0%.0s' $(seq 64))\"}" >/dev/null
[ "$(role_of co)" = none ] && pass "a forged invitation nonce is refused" \
  || fail "forged nonce produced $(role_of co)"

code="$(signup pr '{"role":"parent","full_name":"Trust Parent"}')"
[ "$code" = 200 ] && [ "$(role_of pr)" = parent ] && pass "a parent still signs up" \
  || fail "parent signUp returned $code / role $(role_of pr)"

privacy_of() {
  sql "SELECT COALESCE((SELECT string_agg(r.kind || ':' || (r.version = private.privacy_version()) || ':' || (r.recorded_at > now() - interval '5 minutes'), ',' ORDER BY r.kind)
                          FROM private.privacy_records r JOIN profiles p ON p.id = r.profile_id
                         WHERE p.email = 'signup-trust-${RUN}-$1@test.local'), 'none');"
}
step_of() {
  local token
  token="$(curl -s -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $ANON" -H 'Content-Type: application/json' \
    -d "{\"email\":\"signup-trust-${RUN}-$1@test.local\",\"password\":\"Trust-123456\"}" | sed -n 's/.*"access_token":"\([^"]*\)".*/\1/p')"
  curl -s -X POST "$API/rest/v1/rpc/my_privacy_step" -H "apikey: $ANON" -H "Authorization: Bearer $token" -H 'Content-Type: application/json' -d '{}'
}

[ "$(privacy_of pr)" = must_accept:true:true ] && [ "$(step_of pr)" = '"must_accept"' ] \
  && pass "a parent who signs up without saying yes is asked to accept the policy" \
  || fail "no yes at sign-up gave record $(privacy_of pr) and step $(step_of pr)"

signup ys '{"role":"parent","privacy_accepted":true,"version":"2099-01-01","privacy_version":"2099-01-01","recorded_at":"2001-01-01"}' >/dev/null
[ "$(privacy_of ys)" = accepted:true:true ] && [ "$(step_of ys)" = '"none"' ] \
  && pass "a yes at sign-up is recorded with the database's own version and time" \
  || fail "a yes at sign-up gave record $(privacy_of ys) and step $(step_of ys)"

admin_invite iv '{"role":"parent"}' >/dev/null
[ "$(privacy_of iv)" = must_accept:true:true ] && pass "an invited parent has not accepted yet" \
  || fail "an invite gave record $(privacy_of iv)"

sql "ALTER TABLE private.privacy_records ADD CONSTRAINT signup_trust_refuse CHECK (false) NOT VALID;" >/dev/null
code="$(signup br '{"role":"parent","privacy_accepted":true}')"
sql "ALTER TABLE private.privacy_records DROP CONSTRAINT signup_trust_refuse;" >/dev/null
[ "$code" = 200 ] && [ "$(role_of br)" = parent ] && [ "$(privacy_of br)" = none ] && [ "$(step_of br)" = '"must_accept"' ] \
  && pass "a privacy record that cannot be saved never stops a sign-up, and that parent is asked later" \
  || fail "with no record possible, sign-up answered $code, role $(role_of br), record $(privacy_of br), step $(step_of br)"

school_of() {
  sql "SELECT COALESCE((SELECT CASE tenant_id WHEN '$TENANT' THEN 'invited' WHEN '$OTHER' THEN 'other' ELSE 'none' END
                          FROM profiles WHERE email = 'signup-trust-${RUN}-$1@test.local'), 'none');"
}
coach_rows() {
  sql "SELECT count(*) FROM coaches c JOIN profiles p ON p.id = c.profile_id
        WHERE p.email = 'signup-trust-${RUN}-$1@test.local' AND c.tenant_id = '$TENANT';"
}
used() { sql "SELECT consumed_at IS NOT NULL FROM staff_invitations WHERE nonce = '$1';"; }
invite_row() {
  sql "INSERT INTO staff_invitations (nonce, email, role, tenant_id, is_coach, expires_at)
       VALUES ('$1', 'signup-trust-${RUN}-$2@test.local', '$3', '$TENANT', $4, now() + interval '$5');" >/dev/null
}

REFUSED=500
NONCE="$(openssl rand -hex 32)"
invite_row "$NONCE" in tenant_admin TRUE '15 minutes'
FORGED="{\"invitation_nonce\":\"$NONCE\",\"role\":\"platform_admin\",\"tenant_id\":\"$OTHER\",\"is_coach\":false}"
admin_invite in "$FORGED" >/dev/null
[ "$(role_of in)" = tenant_admin ] && pass "an invited admin gets the invitation's role, not the metadata's" \
  || fail "invited user got $(role_of in)"
[ "$(school_of in)" = invited ] && pass "…and the invitation's school, not the one in the sign-up" \
  || fail "invited user landed in: $(school_of in) school"
[ "$(coach_rows in)" = 1 ] && pass "…and is also a coach there, as the invitation says" \
  || fail "an invitation marked 'also a coach' made $(coach_rows in) coach rows"
[ "$(used "$NONCE")" = t ] && pass "the invitation is consumed" || fail "the invitation was not consumed"

sql "DELETE FROM auth.users WHERE email = 'signup-trust-${RUN}-in@test.local';" >/dev/null
[ "$(role_of in)" = none ] || fail "setup: the first invited admin is still there, so reuse cannot be tried"
code="$(admin_invite in "{\"invitation_nonce\":\"$NONCE\"}")"
[ "$code" = "$REFUSED" ] && [ "$(role_of in)" = none ] && pass "a used invitation cannot be used again, even by the person it was for" \
  || fail "a used invitation answered $code and produced $(role_of in)"

MINE="$(openssl rand -hex 32)"
invite_row "$MINE" own coach FALSE '15 minutes'
code="$(admin_invite else "{\"invitation_nonce\":\"$MINE\"}")"
[ "$code" = "$REFUSED" ] && [ "$(role_of else)" = none ] && [ "$(used "$MINE")" = f ] && pass "an invitation works only for the email address it was sent to" \
  || fail "someone else's email answered $code and got $(role_of else), invitation used: $(used "$MINE")"
admin_invite own "{\"invitation_nonce\":\"$MINE\"}" >/dev/null
[ "$(role_of own)" = coach ] && [ "$(coach_rows own)" = 1 ] && pass "…and still works for that address" \
  || fail "the invited coach got $(role_of own), $(coach_rows own) coach rows"

LATE="$(openssl rand -hex 32)"
invite_row "$LATE" late coach FALSE '-1 minute'
code="$(admin_invite late "{\"invitation_nonce\":\"$LATE\"}")"
[ "$code" = "$REFUSED" ] && [ "$(role_of late)" = none ] && [ "$(used "$LATE")" = f ] && pass "an invitation past its time is refused" \
  || fail "an expired invitation answered $code and produced $(role_of late)"
sql "UPDATE staff_invitations SET expires_at = now() + interval '15 minutes' WHERE nonce = '$LATE';" >/dev/null
admin_invite late "{\"invitation_nonce\":\"$LATE\"}" >/dev/null
[ "$(role_of late)" = coach ] && pass "…and only because of the time: the same one works before it runs out" \
  || fail "the same invitation before its time gave $(role_of late)"

exit "$FAIL"
