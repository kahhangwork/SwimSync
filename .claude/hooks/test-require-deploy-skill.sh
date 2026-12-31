#!/usr/bin/env bash
set -uo pipefail
unset SWIMSYNC_UNATTENDED
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
H="${RDS_HOOK:-$ROOT/.claude/hooks/require-deploy-skill.sh}"
REAL_M="$(git -C "$ROOT" rev-parse --absolute-git-dir)/swimsync-deploy-ok"
real_before="$( [[ -f "$REAL_M" ]] && cksum <"$REAL_M" || echo absent)"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
git clone -q --depth 3 "file://$ROOT" "$S/c" || { echo "✗ could not clone a scratch repo" >&2; exit 2; }
cd "$S/c"
M="$(git rev-parse --absolute-git-dir)/swimsync-deploy-ok"
git -c user.name=t -c user.email=t -c core.hooksPath=/dev/null commit -q --allow-empty -m neutral || exit 2
git clone -q --bare . "$S/remote" || exit 2
git -C "$S/remote" update-ref refs/heads/main HEAD
git -C "$S/remote" -c user.name=t -c user.email=t tag -fa swimsync-live -m live HEAD
git remote set-url origin "$S/remote"
git update-ref refs/remotes/origin/main HEAD
mkdir "$S/bin" || exit 2
cat >"$S/bin/supabase" <<'SH'
#!/usr/bin/env bash
[[ "$*" == "migration list --remote=cdmjeyauhxcgulhbxmsb --output-format json" ]] || exit 1
[[ "${LIST_SLOW:-}" != 1 ]] || exec sleep 30
[[ "${LIST_EMPTY:-}" != 1 ]] || exit 0
git ls-tree --name-only HEAD:supabase/migrations | jq -Rn --arg missing "${PENDING:-}" --arg target "${LIST_TARGET:-linked}" '
  {target: {kind: $target}, migrations: [inputs | split("_")[0] | select(test("^[0-9]+$")) |
    {local: ., remote: (if . == $missing then null else . end)}]}'
exit "${LIST_EXIT:-0}"
SH
chmod +x "$S/bin/supabase" || exit 2
export PATH="$S/bin:$PATH"
pass=0; fail=0
t() {
  local got r
  jq -n --arg c "$1" '{tool_input:{command:$c}}' | bash "$H" >/dev/null 2>"$S/err"; r=$?
  if [[ $r == 0 ]]; then got=allow; elif [[ $r == 2 ]]; then got=BLOCK; else got="ERR$r"; fi
  if [[ "$got" == "$2" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL %-55s want %s got %s\n' "$1" "$2" "$got"; cat "$S/err"; fi
}
rm -f "$M"
t 'git push origin chore/x:main' BLOCK
t 'git push origin main' BLOCK
t 'git push origin HEAD:refs/heads/main' BLOCK
t 'git fetch origin && git push origin feat:main' BLOCK
t 'git -C . push origin HEAD:main' BLOCK
t 'git push origin +feat:main' BLOCK
t 'git push --all origin' BLOCK
t 'git push --mirror origin' BLOCK
t 'git push origin "feat:main"' BLOCK
t "git push origin 'main'" BLOCK
t 'git commit -m "main"' allow
t 'git push origin feature-branch' allow
t 'git push -u origin feat' allow
t 'git commit -m "then git push origin x:main"' allow
t 'grep -n "git push origin x:main" file' allow
t $'git commit -F - <<\'EOF\'\nmsg: git push origin x:main\nEOF' allow
t 'supabase functions deploy package-emails --yes' BLOCK
t 'sleep 1 & supabase db push --yes --remote' BLOCK
t 'supabase db push --yes --remote' BLOCK
t 'supabase db push --linked' BLOCK
t 'supabase db push --db-url=postgres://x' BLOCK
t 'supabase db push --remote --dry-run' allow
t 'supabase db push' allow
t 'supabase functions list' allow
t 'supabase functions deploy --help' allow
t 'echo supabase functions deploy x' allow
t 'ls -la' allow
t 'cd SwimSyncAdmin && npm test' allow
bash "$H" mark HEAD >/dev/null
t 'git push origin HEAD:main' allow
PENDING=20260309000100 t 'git push origin HEAD:main' BLOCK
PENDING=20260309000100 t 'supabase db push --yes --remote' allow
PENDING=20260309000100 t 'git push origin feature-branch' allow
LIST_TARGET=local t 'git push origin HEAD:main' BLOCK
LIST_EMPTY=1 t 'git push origin HEAD:main' BLOCK
LIST_EXIT=1 t 'git push origin HEAD:main' BLOCK
LIST_SLOW=1 t 'git push origin HEAD:main' BLOCK
grep -q 'Migration check timed out' "$S/err" || { echo 'FAIL missing migration timeout'; fail=$((fail+1)); }
t 'git push origin HEAD~1:main' allow
t 'supabase functions deploy package-emails --yes' allow
t 'supabase functions deploy generate-invoices --workdir /different' BLOCK
t 'supabase --workdir=/different functions deploy generate-invoices' BLOCK
t 'cd /different && supabase db push --remote' BLOCK
t 'cd /different && git push origin HEAD:main' BLOCK
t 'git checkout other && supabase db push --yes --remote' BLOCK
t 'SUPABASE_WORKDIR=/different supabase functions deploy generate-invoices --yes' BLOCK
t 'supabase db push --yes --remote' allow
t 'git push origin :main' BLOCK
t 'git push origin :refs/heads/main' BLOCK
t 'git push origin prototype/x' BLOCK
t 'git push origin "prototype/x"' BLOCK
t "git push origin 'prototype/x'" BLOCK
t 'git push -u origin prototype/x' BLOCK
t 'git push origin prototype/x:main' BLOCK
t 'git push origin HEAD:refs/heads/prototype/x' BLOCK
t 'git push origin :prototype/x' allow
was="$(git rev-parse HEAD)"
git checkout -q -b prototype/y
t 'git push' BLOCK
t 'git push origin HEAD' BLOCK
t 'git push origin HEAD:main' BLOCK
t 'git push --all origin' BLOCK
git checkout -q --detach "$was"; git branch -q -D prototype/y
bash "$H" mark HEAD~1 >/dev/null
t 'git push origin HEAD:main' BLOCK
bash "$H" mark HEAD >/dev/null || exit 2
t 'supabase functions deploy x --yes' allow
git update-ref refs/remotes/origin/main HEAD~1
t 'supabase functions deploy x --yes' BLOCK
git update-ref refs/remotes/origin/main HEAD
t 'supabase functions deploy x --yes' allow
read -r s ts base <"$M"; printf '%s %s %s\n' "$s" "$((ts-7300))" "$base" >"$M"
t 'supabase functions deploy x --yes' BLOCK
printf 'garbage notanumber\n' >"$M"
t 'supabase functions deploy x --yes' BLOCK
t 'git push origin HEAD:main' BLOCK
says() {
  local out want="$1"; shift
  out="$(bash "$H" mark HEAD "$@" 2>&1)" && out="marked: ${out##*$'\n'}" || out="refused: $out"
  if [[ "$out" == *"$want"* ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL mark: want "%s" got "%s"\n' "$want" "$out"; fi
}
git update-ref refs/remotes/origin/main HEAD
commit() { git -c user.name=t -c user.email=t -c core.hooksPath=/dev/null commit -qm "$1"; }
echo x >docs-probe.txt; git add docs-probe.txt; commit docs
says 'marked: ✓ /deploy gate marked'
echo x >SwimSyncAdmin/evidence-probe.txt; git add SwimSyncAdmin/evidence-probe.txt; commit probe
rm -f "$M"
t 'git push origin HEAD:main' BLOCK
says 'refused: usage' --waived "retired"
says 'refused: usage' --unknown
[[ ! -f "$M" ]] && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL refused mark wrote a marker"; }
says 'marked: ✓ /deploy gate marked'
t 'git push origin HEAD:main' allow
echo y >SwimSyncAdmin/evidence-probe.txt; git add SwimSyncAdmin/evidence-probe.txt; commit probe2
t 'git push origin HEAD:main' BLOCK
(cd SwimSyncAdmin && bash "$H" mark HEAD >/dev/null) || fail=$((fail+1))
t 'git push origin HEAD:main' allow
bash "$H" clear >/dev/null
t 'git push origin HEAD:main' BLOCK
mkdir -p supabase/migrations
bash "$H" mark HEAD >/dev/null || fail=$((fail+1))
echo probe >supabase/migrations/test.sql
t 'supabase db push --yes --remote' BLOCK
git add supabase/migrations/test.sql
commit billing
t 'supabase functions deploy generate-invoices --yes' BLOCK
says 'refused: Billing comparison blocked: Missing billing comparison'
t 'git push origin HEAD:main' BLOCK
t 'supabase functions deploy generate-invoices --yes' BLOCK
git -C "$S/remote" fetch -q "$S/c" HEAD
git -C "$S/remote" update-ref refs/heads/main FETCH_HEAD
git update-ref refs/remotes/origin/main HEAD
says 'refused: Billing comparison blocked: Missing billing comparison'
real_after="$( [[ -f "$REAL_M" ]] && cksum <"$REAL_M" || echo absent)"
[[ "$real_before" == "$real_after" ]] || { echo "✗ the real checkout's marker changed during the test"; fail=$((fail+1)); }
echo "pass=$pass fail=$fail"
[[ $fail == 0 ]]
