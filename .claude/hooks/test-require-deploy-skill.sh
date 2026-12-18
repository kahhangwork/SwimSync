#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
H="${RDS_HOOK:-$ROOT/.claude/hooks/require-deploy-skill.sh}"
REAL_M="$(git -C "$ROOT" rev-parse --absolute-git-dir)/swimsync-deploy-ok"
real_before="$( [[ -f "$REAL_M" ]] && cksum <"$REAL_M" || echo absent)"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
git clone -q --depth 3 "file://$ROOT" "$S/c" || { echo "✗ could not clone a scratch repo" >&2; exit 2; }
cd "$S/c"
M="$(git rev-parse --absolute-git-dir)/swimsync-deploy-ok"
git update-ref refs/remotes/origin/main HEAD
export RDS_NIGHTLY="100 success"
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
t 'git push origin HEAD~1:main' allow
t 'supabase functions deploy package-emails --yes' allow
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
read -r s ts <"$M"; printf '%s %s\n' "$s" "$((ts-7300))" >"$M"
t 'supabase functions deploy x --yes' BLOCK
printf 'garbage notanumber\n' >"$M"
t 'supabase functions deploy x --yes' BLOCK
t 'git push origin HEAD:main' BLOCK
says() {
  local out want="$1"; shift
  out="$(bash "$H" mark HEAD "$@" 2>&1)" && out="marked: $out" || out="refused: $out"
  if [[ "$out" == *"$want"* ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL mark: want "%s" got "%s"\n' "$want" "$out"; fi
}
git update-ref refs/remotes/origin/main HEAD
commit() { git -c user.name=t -c user.email=t -c core.hooksPath=/dev/null commit -qm "$1"; }
echo x >docs-probe.txt; git add docs-probe.txt; commit docs
says 'marked: ✓ /deploy gate marked'
echo x >SwimSyncAdmin/evidence-probe.txt; git add SwimSyncAdmin/evidence-probe.txt; commit probe
rm -f "$M"
says 'refused: ✗ drivers: this changes an app and no UI-driver pass is recorded'
[[ ! -f "$M" ]] && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL mark: a refused mark still wrote the marker"; }
says 'refused: ✗ --waived needs' --waived "  "
rm -f "$M"
says '↷ drivers waived by the user: ship it, the nightly will check' --waived "ship it, the nightly will check"
[[ -f "$M" ]] && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL mark: a waived mark wrote no marker"; }
W="$(git rev-parse --git-common-dir)/swimsync-drivers/waivers.log"
grep -q 'ship it, the nightly will check' "$W" && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL mark: the waiver was not logged"; }
says 'refused: usage' --wavied "typo"
E="$(git rev-parse --git-common-dir)/swimsync-drivers"; mkdir -p "$E"; F="$E/$(git rev-parse 'HEAD^{tree}')"
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
says 'marked: ✓ drivers: 1 passed on this exact tree'
printf 'base\t%s\nnightly\t100\nover-cap\tnightly\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
says 'marked: ↷ drivers: over the cap on this exact tree, 0 red-nightly'
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\n' "$(git rev-parse origin/main)" >"$F"
says 'refused: ✗ drivers: this changes an app'
printf 'base\t%s\nCOMPLETE\n' "$(git rev-parse HEAD)" >"$F"
says 'refused: ✗ drivers: this changes an app'
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
RDS_NIGHTLY="101 failure" says 'refused: ✗ drivers: nightly 101 is red and this record read 100'
RDS_NIGHTLY="100 failure" says 'marked: ✓ drivers: 1 passed'
RDS_NIGHTLY="101 success" says 'marked: ✓ drivers: 1 passed'
RDS_NIGHTLY="" says 'marked: ⚠ drivers: could not read the last nightly'
printf 'base\t%s\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
says 'refused: ✗ drivers: this record names no nightly'
printf 'base\t%s\nnightly\tnone\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
RDS_NIGHTLY="101 failure" says 'marked: ✓ drivers: 0 passed'
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main~1)" >"$F"
says 'refused: ✗ drivers: this changes an app'
printf 'base\t%s\noffline\tx\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
says 'refused: ✗ drivers: recorded with --offline'
out="$(cd SwimSyncAdmin && bash "$H" mark HEAD 2>&1)" && out="marked: $out" || out="refused: $out"
[[ "$out" == *"recorded with --offline"* ]] && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL mark from a subfolder: $out"; }
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$F"
echo y >SwimSyncAdmin/evidence-probe.txt; git add SwimSyncAdmin/evidence-probe.txt; commit probe2
says 'refused: ✗ drivers: this changes an app'
git revert --no-edit -q HEAD >/dev/null 2>&1 || git -c user.name=t -c user.email=t -c core.hooksPath=/dev/null revert --no-edit HEAD >/dev/null
printf 'base\t%s\nnightly\t100\nx\t1/1\tPASS\nCOMPLETE\n' "$(git rev-parse origin/main)" >"$E/$(git rev-parse 'HEAD^{tree}')"
bash "$H" mark HEAD >/dev/null 2>&1
t 'git push origin HEAD:main' allow
t 'git push origin HEAD~1:main' BLOCK
real_after="$( [[ -f "$REAL_M" ]] && cksum <"$REAL_M" || echo absent)"
[[ "$real_before" == "$real_after" ]] || { echo "✗ the real checkout's marker changed during the test"; fail=$((fail+1)); }
echo "pass=$pass fail=$fail"
[[ $fail == 0 ]]
