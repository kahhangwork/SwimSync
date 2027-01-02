#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
H="${HOOK:-$ROOT/.claude/hooks/block-unattended.sh}"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
pass=0; fail=0
run() {
  local mode="$1" cmd="$2" want="$3" got r
  if [[ "$mode" == on ]]; then
    jq -n --arg c "$cmd" '{tool_input:{command:$c}}' | SWIMSYNC_UNATTENDED=1 "${BASH_BIN:-bash}" "$H" >/dev/null 2>"$S/err"; r=$?
  else
    jq -n --arg c "$cmd" '{tool_input:{command:$c}}' | env -u SWIMSYNC_UNATTENDED bash "$H" >/dev/null 2>"$S/err"; r=$?
  fi
  if [[ $r == 0 ]]; then got=allow; elif [[ $r == 2 ]]; then got=BLOCK; else got="ERR$r"; fi
  if [[ "$got" == "$want" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL [%s] %-60s want %s got %s\n' "$mode" "$cmd" "$want" "$got"; cat "$S/err"; fi
}
t() { run on "$1" "$2"; }

t 'git push' BLOCK
t $'git \\\n  push' BLOCK
t $'git pu\\\nsh' BLOCK
t $'cat <<EOF && git push\ntext\nEOF' BLOCK
t $'cat <<"EOF" | git pu\\\nsh\ntext\nEOF' BLOCK
t $'cat <<EOF && npm install "left-pad"\ntext\nEOF' BLOCK
t $'cat <<EOF\ngit push\nEOF' allow
t $'cat <<EOF\nEOF\ngit push' BLOCK
t $'cat <<EOF # don\'t trim\ntext\nEOF\ngit push\necho \'done\'' BLOCK
t 'echo ${unset:-Lesson #3} && npm install "left-pad"' BLOCK
t $'echo "git pu\\\nsh"' allow
t $'cat <<EOF && git status\ntext\nEOF' allow
t $'cat <<ONE <<TWO\nfirst\nONE\ngit push\nTWO' allow
t $'git commit -m "$(cat <<\'EOF\'\nfix: refuse a git push overnight\nEOF\n)"' allow
t $'echo "<<EOF"\ngit push\nEOF' BLOCK
t $'bash -c "git pu\\\nsh"' BLOCK
t 'git push origin HEAD:refs/heads/x' BLOCK
t 'git -C /wt push --dry-run origin HEAD' BLOCK
t 'git -c core.sshCommand=ssh push' BLOCK
t 'cd /x && git push' BLOCK
t 'FOO=1 git push' BLOCK
t '/usr/bin/git push' BLOCK
t 'bash -c "git push origin main"' BLOCK
t "sh -c 'git push'" BLOCK
t 'eval "git push"' BLOCK
t 'git push>push.log' BLOCK
t 'git push 2>push.log' BLOCK
t 'git commit -m "$(git push origin feature)"' BLOCK
t 'echo `git push`' BLOCK
t 'git commit -m "$(date) note"' allow
t 'git status' allow
t 'git commit -m "do not git push yet"' allow
t 'git log --oneline -5' allow
t 'grep -n "git push" CLAUDE.md' allow

t 'git commit --no-verify -m x' BLOCK
t 'git commit -nm x' BLOCK
t 'git -c core.hooksPath=/dev/null commit -m x' BLOCK
t 'git config core.hooksPath /tmp/none' BLOCK
t 'git commit -m x' allow
t 'git commit --amend --no-edit' allow
t 'git merge --ff-only main' allow
t 'bash .claude/hooks/require-deploy-skill.sh mark abc123' BLOCK
t '.claude/hooks/require-deploy-skill.sh mark --waived "x"' BLOCK
t 'bash .claude/hooks/test-require-deploy-skill.sh' allow

t 'supabase db push --remote' BLOCK
t 'supabase db push' BLOCK
t 'supabase migration list --remote' BLOCK
t 'supabase db dump --linked' BLOCK
t 'supabase db query --db-url postgres://x "select 1"' BLOCK
t 'supabase functions deploy generate-invoices' BLOCK
t 'supabase link --project-ref abc' BLOCK
t 'supabase secrets list --project-ref abc' BLOCK
t 'supabase --workdir . functions deploy generate-invoices' BLOCK
t 'supabase --debug db push' BLOCK
t 'supabase functions delete generate-invoices' BLOCK
t 'supabase secrets set X=1' BLOCK
t 'supabase storage rm ss:///x' BLOCK
t 'supabase gen types typescript --local' allow
t 'supabase status' allow
t 'supabase test db' allow
t 'supabase functions serve generate-invoices --no-verify-jwt' allow
t 'supabase migration list' allow

t 'scripts/prod-query-ro.sh "select 1"' BLOCK
t $'scripts/prod-que\\\nry-ro.sh "select 1"' BLOCK
t 'bash scripts/prod-query-ro.sh "select 1"' BLOCK
t 'bash "$ROOT/scripts/prod-query-ro.sh" "select 1"' BLOCK
t 'cat scripts/prod-query-ro.sh' BLOCK

t 'vercel deploy --prod' BLOCK
t 'npx vercel ls' BLOCK
t 'vercel' BLOCK
t 'vercel>d.log' BLOCK
t 'ls vercel.json' allow
t 'wrangler deploy' BLOCK
t 'npx wrangler@4.177.0 rollback' BLOCK
t 'npx opennextjs-cloudflare deploy' BLOCK
t 'npx @opennextjs/cloudflare deploy' BLOCK
t 'node_modules/.bin/wrangler2 deploy' BLOCK
t 'cat SwimChapterApp/wrangler.jsonc' allow

t 'gh workflow run ui-drivers.yml' BLOCK
t 'gh run rerun 123' BLOCK
t 'gh run rerun 123 --failed' BLOCK
t 'gh -R o/r workflow run ui-drivers.yml' BLOCK
t 'gh --repo o/r run rerun 123' BLOCK
t 'gh run view 123' allow
t 'gh run list --workflow=ui-drivers.yml' allow

t '.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh' BLOCK
t 'bash .claude/skills/run-ui-playwright/drivers/run-all-drivers.sh --skip x' BLOCK
t 'run-all-drivers.sh --only "$DRIVER"' BLOCK
t 'run-all-drivers.sh --only ""' BLOCK
t 'run-all-drivers.sh --only $DRIVER' BLOCK
t 'bash run-all-drivers.sh --only app-auth --only ""' BLOCK
t 'run-all-drivers.sh --only "" --only app-auth' BLOCK
t 'run-all-drivers.sh --only a --only b' allow
t '.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh --only verify-app-auth' allow
t '.claude/skills/run-ui-playwright/drivers/run-all-drivers.sh --only=verify-app-auth' allow

t 'npm install left-pad' BLOCK
t 'npm i left-pad' BLOCK
t 'cd SwimChapterAdmin && npm install --save-dev left-pad' BLOCK
t 'npm add left-pad' BLOCK
t 'npx expo install expo-camera' BLOCK
t 'yarn add left-pad' BLOCK
t 'pnpm add left-pad' BLOCK
t 'npm install "left-pad"' BLOCK
t "npm install '@scope/pkg@^2'" BLOCK
t 'npm install >install.log' allow
t 'git commit -m "npm install x"' allow
t 'npm --prefix SwimChapterApp install left-pad' BLOCK
t 'npm --prefix SwimChapterApp install' allow
t 'npm install' allow
t 'npm ci' allow
t 'cd SwimChapterApp && npm install --no-audit' allow
t 'npm test' allow
t 'npm run typecheck' allow

run off 'git push' allow
run off 'supabase db push --remote' allow
run off 'scripts/prod-query-ro.sh "select 1"' allow
run off 'gh workflow run ui-drivers.yml' allow
run off 'npm install left-pad' allow

BASHP="$(command -v "${BASH_BIN:-bash}")"
jq -n '{tool_input:{command:"git status"}}' | env PATH=/nonexistent SWIMSYNC_UNATTENDED=1 "$BASHP" "$H" >/dev/null 2>&1; r=$?
if [[ $r == 2 ]]; then pass=$((pass+1)); else fail=$((fail+1)); echo "FAIL the hook must refuse when it cannot run (no jq on PATH): got exit $r"; fi

echo "block-unattended: $pass passed, $fail failed"
((fail == 0))
