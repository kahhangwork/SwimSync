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
cd "$S/c" || exit 2
if git symbolic-ref -q HEAD >/dev/null; then git branch -m scratch; else git checkout -q -b scratch; fi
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
start="$(git rev-parse HEAD)"
git checkout -q -B main
t 'git push origin "$(git branch --show-current)"' BLOCK
t 'git push origin $BRANCH' BLOCK
t 'git push origin `git branch --show-current`' BLOCK
t 'git push origin "HEAD:${TARGET:-main}"' BLOCK
t 'git push origin HEAD:${TARGET:-main}' BLOCK
t 'git push origin HEAD' BLOCK
t 'git push origin @' BLOCK
t 'git push origin feat' allow
git checkout -q -B feat
t 'git push origin HEAD' allow
t 'git push origin "HEAD:${TARGET:-main}"' BLOCK
t 'git push origin HEAD:${TARGET:-main}' BLOCK
t 'git push origin $(git branch --show-current):main' BLOCK
t 'git push origin $(git rev-parse $(git branch --show-current)):main' BLOCK
t 'git push origin $(git branch --show-current)' allow
t 'echo $(git push origin HEAD:main)' BLOCK
t 'git push origin prototype/$NAME' BLOCK
t 'TARGET=main; git push origin "HEAD:$TARGET"' BLOCK
t 'output="$(supabase functions deploy package-emails --yes)"' BLOCK
t 'output="$(git push origin HEAD:main 2>&1)"' BLOCK
t $'output="$(git push origin \'HEAD:main\')"' BLOCK
t 'sha="$(git rev-parse HEAD)"; git push origin feat' allow
t 'wrangler deploy' BLOCK
t 'npx wrangler deploy' BLOCK
t 'npx -y wrangler@4.177.0 deploy --config SwimChapterApp/wrangler.jsonc' BLOCK
t 'cd SwimChapterAdmin && npx opennextjs-cloudflare deploy' BLOCK
t 'SwimChapterAdmin/node_modules/.bin/wrangler rollback' BLOCK
t 'npx wrangler versions upload' BLOCK
t 'npx wrangler secret put CRON_SECRET' BLOCK
t 'npx wrangler deploy --env production' BLOCK
t 'npx @opennextjs/cloudflare deploy' BLOCK
t 'npx -y @opennextjs/cloudflare@1.21.2 deploy' BLOCK
t 'npm exec -- wrangler deploy' BLOCK
t 'npx wrangler deploy --env trial --name swimsync-app' BLOCK
t 'npx wrangler deploy --env trial --domain=swimsync.sg' BLOCK
t 'npx wrangler --env trial deploy' BLOCK
t 'npx wrangler delete swimsync-admin --env trial' BLOCK
t 'npx wrangler deploy --dry-run false' BLOCK
t 'SwimChapterAdmin/node_modules/.bin/wrangler2 deploy' BLOCK
t 'npm run build' allow
t 'grep -rn "wrangler deploy" features' allow
t 'npx wrangler deploy --dry-run' allow
t 'npx wrangler dev --port 8790' allow
t 'npx wrangler versions list' allow
t 'npx opennextjs-cloudflare build' allow
t 'npx supabase status' allow
t $'git commit -m "$(printf \'%s\' \'then git push origin HEAD:main\')"' allow
t $'# example\\\n# it\'s ready\ngit push origin HEAD:main # it\'s reviewed' BLOCK
t 'git push -u origin "$(git branch --show-current)"' allow
t 'git push' allow
t 'git --git-dir="$PWD/.git" push origin' BLOCK
t 'git -C "$WT" push' BLOCK
t 'git -C "$WT" push origin feat' allow
git checkout -q --detach "$start"; git branch -q -D feat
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
t $'git push origin \\\n  HEAD:main' BLOCK
t $'git pu\\\nsh origin HEAD:main' BLOCK
t $'supabase \\\n  db push --yes --remote' BLOCK
t $'ls # done \\\ngit push origin HEAD:main' BLOCK
t $'cat <<EOF && git push origin HEAD:main\nx\nEOF' BLOCK
t $'supabase db push --yes --remote \\\n# --dry-run done' BLOCK
t $'echo x\\\n#y; git push origin HEAD:main' BLOCK
t $'cat <<EOF && \\\ngit push origin HEAD:main\nx\nEOF' BLOCK
t $'cat <<EOF >notes.txt \\\n  2>&1\ngit push origin x:main\nEOF' allow
t $'cat <<\'EOF\' # ends in \\\nexample \\\nEOF\ngit push origin HEAD:main\ncat <<EOF\nx\nEOF' BLOCK
t $'supabase db push --yes "--re\\\nmote"' BLOCK
t $'git push origin "HEAD:\\\nmain"' BLOCK
t $'cat <<\'EOF\'\n  EOF\nIt\'s an example\nEOF\ngit push origin HEAD:main # it\'s reviewed' BLOCK
t $'cat <<\'EOF\'\nEOF \nIt\'s an example\nEOF\ngit push origin HEAD:main # it\'s reviewed' BLOCK
t $'cat <<\'EOF\'\n  EOF\ngit push origin HEAD:main\nEOF' allow
t $'cat <<-EOF\n\tgit push origin HEAD:main\n\tEOF' allow
t $'cat <<-EOF\n\tx\n\tEOF\ngit push origin HEAD:main' BLOCK
t $'echo it\\\'s\ngit push origin HEAD:main\necho \'a > b\'' BLOCK
t $'echo it\\\'s & git push origin "HEAD:main"; echo \'a b\'' BLOCK
t 'git push origin HEAD:ma\in' BLOCK
t $'git commit -m \'it\'\\\'\'s; git push origin HEAD:main\'' allow
t $'cat <<EOF && echo "Release #42" && \\\ngit push origin HEAD:main\nmessage\nEOF' BLOCK
t 'git push origin HEAD:refs\/heads\/main' BLOCK
t $'cat <<END-MSG\nEND\nIt\'s a note\nEND-MSG\ngit push origin HEAD:main\n# it\'s reviewed' BLOCK
t $'cat <<\'END MSG\'\nIt\'s a note\nEND MSG\ngit push origin HEAD:main; echo \'a b\'' BLOCK
t $'cat <<\\EOF\ngit push origin HEAD:main\nEOF' allow
t $'echo $\'it\\\'s\'; git push origin HEAD:main; echo \'a b\'' BLOCK
t 'git push "$REMOTE" HEAD:main' BLOCK
t 'git -C "a b" push origin HEAD:main' BLOCK
t $'ls # see <<EOF\ngit push origin HEAD:main\nEOF' BLOCK
t 'git push origin "HEAD~1:main"' BLOCK
t "git push origin 'HEAD^{commit}:main'" BLOCK
t 'git -c "color.ui=false" push origin HEAD:main' BLOCK
t 'git -c color.ui=false push origin HEAD:main' BLOCK
t 'git --work-tree . push origin HEAD:main' BLOCK
t $'echo "Release #42"; cat <<\'EOF\'\nIt\'s a note\nEOF\ngit push origin HEAD:main # it\'s reviewed' BLOCK
t $'git commit -m "fix #42 $(cat <<\'EOF\'\nit\'s "git push origin HEAD:main"\nEOF\n)"' allow
t $'cat <<EOF; supabase functions deploy x --yes\nx\nEOF' BLOCK
t $'cat <<EOF\nEOF\ngit push origin HEAD:main\ncat <<EOF\nx\nEOF' BLOCK
t $'cat <<EOF >notes.txt\ngit push origin x:main\nEOF' allow
t $'git commit -m "x" \\\n  -m "git push origin main"' allow
t 'supabase db push --yes --remote 2>&1 # --dry-run done' BLOCK
t 'supabase db push --yes --remote # --dry-run done' BLOCK
t 'supabase functions deploy x --yes 2>&1 # see --help first' BLOCK
t $'ls # it\'s fine\ngit push origin HEAD:main # it\'s reviewed' BLOCK
t 'git push origin feat # not git push origin HEAD:main; git push origin main' allow
t 'git commit -m "fix #12" && git push origin HEAD:main' BLOCK
t 'git commit -m "a > b" && git push origin HEAD:main' BLOCK
t 'git commit -m "a > b" 2>&1' allow
t 'git push origin feat 2>&1' allow
t 'cd SwimChapterAdmin && npm test' allow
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
git checkout -q main
t 'git push origin $BRANCH' BLOCK
t 'git push origin main' allow
git checkout -q --detach
t 'supabase functions deploy package-emails --yes' allow
t 'supabase functions deploy generate-invoices --workdir /different' BLOCK
t 'supabase --workdir=/different functions deploy generate-invoices' BLOCK
t 'cd /different && supabase db push --remote' BLOCK
t 'cd /different && git push origin HEAD:main' BLOCK
t 'git checkout other && supabase db push --yes --remote' BLOCK
t 'SUPABASE_WORKDIR=/different supabase functions deploy generate-invoices --yes' BLOCK
t 'supabase db push --yes --remote' allow
t 'supabase functions deploy x --yes 2>&1' allow
t $'supabase functions deploy x \\\n  --yes 2>&1' allow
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
t 'git push -u origin "$(git branch --show-current)"' BLOCK
t 'git push origin $BRANCH' BLOCK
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
git clone -q "$S/remote" "$S/other"
t "git --git-dir $S/other/.git push origin HEAD:main" BLOCK
t "git --git-dir=$S/other/.git push origin HEAD:main" BLOCK
t "git --git-dir .git push origin HEAD:main" allow
stray="$(git -c user.name=t -c user.email=t commit-tree -m stray 'HEAD^{tree}')"
for name in 'fix/a#1 fix/a_1' 'fix/a&1 fix/a_1' 'fix/a(1 fix/a_1'; do
  git update-ref "refs/heads/${name% *}" "$stray"; git update-ref "refs/heads/${name#* }" HEAD
  t "git push origin \"${name% *}:main\"" BLOCK
  git update-ref -d "refs/heads/${name% *}"; git update-ref -d "refs/heads/${name#* }"
done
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
  out="$(bash "$H" mark "$@" 2>&1)" && out="marked: ${out##*$'\n'}" || out="refused: $out"
  if [[ "$out" == *"$want"* ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL mark: want "%s" got "%s"\n' "$want" "$out"; fi
}
git update-ref refs/remotes/origin/main HEAD
commit() { git -c user.name=t -c user.email=t -c core.hooksPath=/dev/null commit -qm "$1"; }
echo x >docs-probe.txt; git add docs-probe.txt; commit docs
says 'marked: ✓ /deploy gate marked' HEAD
echo x >SwimChapterAdmin/evidence-probe.txt; git add SwimChapterAdmin/evidence-probe.txt; commit probe
rm -f "$M"
t 'git push origin HEAD:main' BLOCK
says 'refused: usage' HEAD --waived "retired"
says 'refused: usage' HEAD --unknown
says 'refused: usage' --unknown
says 'refused: usage' --billing HEAD extra
says 'refused: Billing comparison blocked: Missing billing comparison' --billing HEAD
[[ ! -f "$M" ]] && pass=$((pass+1)) || { fail=$((fail+1)); echo "FAIL refused mark wrote a marker"; }
says 'marked: ✓ /deploy gate marked' HEAD
t 'git push origin HEAD:main' allow
echo y >SwimChapterAdmin/evidence-probe.txt; git add SwimChapterAdmin/evidence-probe.txt; commit probe2
t 'git push origin HEAD:main' BLOCK
(cd SwimChapterAdmin && bash "$H" mark HEAD >/dev/null) || fail=$((fail+1))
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
  python3 - "$E" "$1" "$(git rev-parse HEAD)" "${remote%% *}" "${remote##* }" <<'PY'
import datetime, json, sys
path, hours, head, main, live = sys.argv[1:]
started = datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=int(hours))
json.dump(dict(head=head, main=main, live=live, run="1", differences=0, digest="d" * 64, attempt=1,
               started=started.isoformat()), open(path, "w"))
PY
}
remember() {
  printf '%s %s %s %s\n' "$(git rev-parse HEAD)" "$(date +%s)" "$remote" \
    "$(python3 -c 'import hashlib, sys; print(hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest())' "$E")" >"$M"
}
remote="${state% *}"
evidence 1
remember
t 'supabase functions deploy generate-invoices --yes' allow
t 'supabase db push --yes --remote' allow
t 'git push origin HEAD:main' allow
t 'git push origin HEAD~1:main' BLOCK
evidence 2
t 'supabase functions deploy generate-invoices --yes' BLOCK
evidence 25
remember
t 'supabase functions deploy generate-invoices --yes' BLOCK
t 'supabase db push --yes --remote' BLOCK
t 'git push origin HEAD:main' BLOCK
echo '^nothing$' >scripts/lib/billing-paths.txt
t 'supabase functions deploy generate-invoices --yes' BLOCK
git checkout -q HEAD -- scripts/lib/billing-paths.txt
rm -f "$E" "$M"
says 'refused: Billing comparison blocked: Missing billing comparison' HEAD
t 'git push origin HEAD:main' BLOCK
t 'supabase functions deploy generate-invoices --yes' BLOCK
git -C "$S/remote" fetch -q "$S/c" HEAD
git -C "$S/remote" update-ref refs/heads/main FETCH_HEAD
git update-ref refs/remotes/origin/main HEAD
says 'refused: Billing comparison blocked: Missing billing comparison' HEAD
real_after="$( [[ -f "$REAL_M" ]] && cksum <"$REAL_M" || echo absent)"
[[ "$real_before" == "$real_after" ]] || { echo "✗ the real checkout's marker changed during the test"; fail=$((fail+1)); }
echo "pass=$pass fail=$fail"
[[ $fail == 0 ]]
