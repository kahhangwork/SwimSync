#!/usr/bin/env bash
# Table test for require-deploy-skill.sh. Run from the repo root:
#   bash .claude/hooks/test-require-deploy-skill.sh
# Saves and restores any real marker. Exit 0 = every case as expected.
set -uo pipefail
H=.claude/hooks/require-deploy-skill.sh
M="$(git rev-parse --absolute-git-dir)/swimsync-deploy-ok"
saved=""; [[ -f "$M" ]] && saved="$(cat "$M")"
trap '[[ -n "$saved" ]] && printf "%s\n" "$saved" >"$M" || rm -f "$M"' EXIT
pass=0; fail=0
t() {
  local got r
  jq -n --arg c "$1" '{tool_input:{command:$c}}' | bash "$H" >/dev/null 2>/tmp/rds.err; r=$?
  if [[ $r == 0 ]]; then got=allow; elif [[ $r == 2 ]]; then got=BLOCK; else got="ERR$r"; fi
  if [[ "$got" == "$2" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL %-55s want %s got %s\n' "$1" "$2" "$got"; cat /tmp/rds.err; fi
}
rm -f "$M"
# no marker
t 'git push origin chore/x:main' BLOCK
t 'git push origin main' BLOCK
t 'git push origin HEAD:refs/heads/main' BLOCK
t 'git fetch origin && git push origin feat:main' BLOCK
t 'git -C . push origin HEAD:main' BLOCK
t 'git push origin +feat:main' BLOCK
t 'git push --all origin' BLOCK
t 'git push --mirror origin' BLOCK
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
# marker on HEAD
bash "$H" mark HEAD >/dev/null
t 'git push origin HEAD:main' allow
t 'git push origin HEAD~1:main' allow
t 'supabase functions deploy package-emails --yes' allow
t 'supabase db push --yes --remote' allow
t 'git push origin :main' BLOCK
t 'git push origin :refs/heads/main' BLOCK
# marker on an older commit: pushing a newer one is refused
bash "$H" mark HEAD~1 >/dev/null
t 'git push origin HEAD:main' BLOCK
# stale marker
read -r s ts <"$M"; printf '%s %s\n' "$s" "$((ts-7300))" >"$M"
t 'supabase functions deploy x --yes' BLOCK
# corrupt marker never unlocks (and never errors open)
printf 'garbage notanumber\n' >"$M"
t 'supabase functions deploy x --yes' BLOCK
t 'git push origin HEAD:main' BLOCK
echo "pass=$pass fail=$fail"
[[ $fail == 0 ]]
