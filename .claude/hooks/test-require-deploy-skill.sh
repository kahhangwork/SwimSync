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
t 'git push origin HEAD:main>out.log' BLOCK
t 'git push origin HEAD:main 2>&1' BLOCK
t '>out.log git push origin HEAD:main' BLOCK
t 'supabase db push --yes --remote 2>&1 # --dry-run done' BLOCK
t 'supabase db push --yes --remote # --dry-run done' BLOCK
t 'supabase functions deploy x --yes 2>&1 # see --help first' BLOCK
t $'ls # it\'s fine\ngit push origin HEAD:main # it\'s reviewed' BLOCK
t 'git push origin feat # not git push origin HEAD:main; git push origin main' allow
t 'git commit -m "fix #12" && git push origin HEAD:main' BLOCK
t 'git commit -m "a > b" && git push origin HEAD:main' BLOCK
t 'git commit -m "a > b" 2>&1' allow
t 'git push origin feat 2>&1' allow
t 'cd SwimSyncAdmin && npm test' allow
bash "$H" mark HEAD >/dev/null
t 'git push origin HEAD:main' allow
t 'git push origin HEAD~1:main' allow
t 'supabase functions deploy package-emails --yes' allow
t 'supabase functions deploy generate-invoices --workdir /different' BLOCK
t 'supabase --workdir=/different functions deploy generate-invoices' BLOCK
t 'cd /different && supabase db push --remote' BLOCK
t 'cd /different && git push origin HEAD:main' BLOCK
t 'git checkout other && supabase db push --yes --remote' BLOCK
t 'SUPABASE_WORKDIR=/different supabase functions deploy generate-invoices --yes' BLOCK
t 'supabase db push --yes --remote' allow
t 'supabase functions deploy x --yes 2>&1' allow
t 'supabase functions deploy x --yes >out.log 2>&1' allow
t 'supabase functions deploy x --yes &>out.log' allow
t 'supabase functions deploy x --yes &>>logs/out.log' allow
t 'supabase functions deploy x --yes &>> "my out.log"' BLOCK
t 'supabase functions deploy x --yes > "$log"' BLOCK
t 'supabase functions deploy x --yes >$log' BLOCK
t 'supabase functions deploy x --yes &> "supabase"/functions/x/index.ts' BLOCK
t 'supabase functions deploy $NAME --yes 2>&1' BLOCK
t 'supabase functions deploy "$NAME" --yes' BLOCK
t 'supabase functions deploy x --yes >&2' allow
t 'supabase functions deploy >out.log x --yes' allow
t 'supabase functions deploy --yes 2>&1' BLOCK
t 'supabase functions deploy --yes >out.log' BLOCK
t 'supabase functions deploy --project-ref abc --yes 2>&1' BLOCK
t 'supabase functions deploy --project-ref abc --yes' BLOCK
t 'supabase db push --yes --remote &>supabase/migrations/1_x.sql' BLOCK
t 'supabase db push --yes --remote &>Supabase/config.toml' BLOCK
cd supabase || exit 2
t 'supabase functions deploy x --yes &>functions/x/index.ts' BLOCK
t 'supabase functions deploy x --yes 2>&1' allow
cd .. || exit 2
t 'supabase db push --yes --remote > "supabase/migrations/1_x.sql"' BLOCK
t 'supabase db push --yes --remote 2>&1' allow
t 'supabase db push --yes --remote 2>/dev/null </dev/null' allow
t 'git push origin HEAD:main 2>&1' allow
t 'supabase functions deploy x --yes & supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes& supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes 2>&1 & supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes 2>&1& supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes &>out.log& supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes 2>&1 && supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes >out.log; supabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes 2>&1 | tee out.log' BLOCK
t 'supabase functions deploy x --yes |& tee out.log' BLOCK
t 'echo x > "a b" & supabase functions deploy y --yes' BLOCK
t $'supabase functions deploy x --yes 2>&1\nsupabase functions deploy y --yes' BLOCK
t 'supabase functions deploy x --yes > >(supabase functions deploy y --yes)' BLOCK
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
live_tag="$(git -C "$S/remote" rev-parse refs/tags/swimsync-live)"
remote_tag() { git -C "$S/remote" -c user.name=t -c user.email=t tag -fam moved swimsync-live "$1" >/dev/null; }
moved() {
  t 'supabase functions deploy x --yes' BLOCK
  t 'supabase db push --yes --remote' BLOCK
  t 'git push origin HEAD:main' BLOCK
}
git branch probe HEAD
t 'git push origin probe:main' allow
printf '#!/bin/sh\ngit -C "%s" branch -f probe HEAD~1 >/dev/null\nexec git-upload-pack "$@"\n' "$S/c" >"$S/advance"
chmod +x "$S/advance"
git config remote.origin.uploadpack "$S/advance"
t 'git push origin probe:main' BLOCK
git config --unset remote.origin.uploadpack
git branch -q -D probe
git -C "$S/remote" update-ref refs/heads/main HEAD~1
moved
git -C "$S/remote" update-ref refs/heads/main "$(git rev-parse HEAD)"
t 'supabase functions deploy x --yes' allow
remote_tag HEAD~1
moved
git -C "$S/remote" tag -d swimsync-live >/dev/null
moved
remote_tag HEAD
moved
git -C "$S/remote" update-ref refs/tags/swimsync-live "$live_tag"
t 'supabase functions deploy x --yes' allow
git remote set-url origin "$S/missing"
moved
git remote set-url origin "$S/remote"
t 'supabase functions deploy x --yes' allow
read -r s ts state <"$M"
printf '%s %s %s\n' "$s" "$ts" "${state%% *}" >"$M"
t 'supabase functions deploy x --yes' BLOCK
printf '%s %s %s\n' "$s" "$((ts-7300))" "$state" >"$M"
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
E="$(git rev-parse --absolute-git-dir)/swimsync-billing-comparison.json"
evidence() {
  python3 - "$E" "$1" "$(git rev-parse HEAD)" "${state%% *}" "${state##* }" <<'PY'
import datetime, json, sys
path, hours, head, main, live = sys.argv[1:]
started = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=int(hours))
json.dump(dict(head=head, main=main, live=live, run="1", differences=0, digest="d" * 64, attempt=1,
               started=started.isoformat()), open(path, "w"))
PY
}
printf '%s %s %s\n' "$(git rev-parse HEAD)" "$(date +%s)" "$state" >"$M"
evidence 1
t 'supabase functions deploy generate-invoices --yes' allow
t 'supabase db push --yes --remote' allow
t 'git push origin HEAD:main' allow
evidence 25
t 'supabase functions deploy generate-invoices --yes' BLOCK
t 'supabase db push --yes --remote' BLOCK
t 'git push origin HEAD:main' BLOCK
echo '^nothing$' >scripts/lib/billing-paths.txt
t 'supabase functions deploy generate-invoices --yes' BLOCK
git checkout -q HEAD -- scripts/lib/billing-paths.txt
rm -f "$E" "$M"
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
