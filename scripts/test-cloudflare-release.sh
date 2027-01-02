#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
export CALLS="$S/calls"
ID=01234567-89ab-cdef-0123-456789abcdef
cat > "$S/npx" <<'STUB'
#!/usr/bin/env bash
echo "${*:3}" >> "$CALLS"
[[ "$4" == upload ]] || exit 0
[[ "$CASE" == upload-fails ]] && exit 1
echo '{"type":"wrangler-session","version":1}' >> "$WRANGLER_OUTPUT_FILE_PATH"
[[ "$CASE" == no-id ]] || echo '{"type":"version-upload","version":1,"version_id":"01234567-89ab-cdef-0123-456789abcdef"}' >> "$WRANGLER_OUTPUT_FILE_PATH"
STUB
cat > "$S/sleep" <<'STUB'
#!/usr/bin/env bash
echo "sleep $1" >> "$CALLS"
STUB
printf '#!/usr/bin/env bash\necho "${HOST:-Linux}"\n' > "$S/uname"
chmod +x "$S/npx" "$S/sleep" "$S/uname"
pass=0; fail=0
t() {
  local name="$1" want="$2" calls="$3" sha="$4" rc got
  : > "$CALLS"
  HOST="${HOST:-Linux}" CASE="$name" PATH="$S:$PATH" WORKERS_CI_COMMIT_SHA="$sha" "$ROOT/scripts/cloudflare-release.sh" >/dev/null 2>&1; rc=$?
  got="$(tr '\n' '|' < "$CALLS")"
  if [[ $rc == "$want" && "$got" == "$calls" ]]; then pass=$((pass + 1))
  else fail=$((fail + 1)); printf 'FAIL %s: want exit %s and "%s", got exit %s and "%s"\n' "$name" "$want" "$calls" "$rc" "$got"; fi
}
SHA=main
COMMIT="$(git -C "$ROOT" rev-parse --short=12 HEAD)"
UP="versions upload --message $COMMIT|"
t ok 0 "${UP}sleep 60|versions deploy $ID@100% --message $COMMIT --yes|" "$SHA"
t upload-fails 1 "$UP" "$SHA"
t no-id 1 "$UP" "$SHA"
t outside-cloudflare 1 "" ""
HOST=Darwin t on-a-mac 1 "" "$SHA"
echo "cloudflare-release: $pass passed, $fail failed"
((fail == 0))
