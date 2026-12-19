#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
grep -q 'CLAUDE.md' AGENTS.md
for skill in .claude/skills/*/SKILL.md; do
  test ".agents/${skill#.claude/}" -ef "$skill" || { echo "Missing Codex link for $skill"; exit 1; }
done
hooks="$(jq -er '.hooks.PreToolUse[] | select(.matcher=="Bash") | .hooks[].command' .codex/hooks.json)"
diff -u <(jq -r '.hooks.PreToolUse[].hooks[].command' .claude/settings.json | sed 's/\$CLAUDE_PROJECT_DIR/$(git rev-parse --show-toplevel)/g') <(echo "$hooks")
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
git init -q "$scratch"
mkdir "$scratch/subdir"
ln -s "$PWD/.claude" "$scratch/.claude"
cd "$scratch/subdir"
git -c core.hooksPath=/dev/null -c user.name=test -c user.email=test commit -qm test --allow-empty
check() {
  local expected="$1" payload hook rc=0
  payload="$(jq -nc --arg command "$2" '{tool_name:"Bash",tool_input:{command:$command}}')"
  while IFS= read -r hook; do
    bash -c "$hook" <<<"$payload" 2>/dev/null || { rc=$?; break; }
  done <<<"$hooks"
  [[ "$rc" == "$expected" ]] || { echo "$2 returned $rc, expected $expected"; exit 1; }
}
check 0 'git status'
check 2 'git stash'
check 2 'supabase db reset'
check 2 'git push origin HEAD:main'
SWIMSYNC_UNATTENDED=1 check 2 'npm install new-package'
echo "Shared skills and Codex shell hooks verified"
