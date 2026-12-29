#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
grep -q 'CLAUDE.md' AGENTS.md
node scripts/test-run-change-drivers.mjs
node scripts/test-wave.mjs
node --test .claude/skills/update-guides/scripts/status.test.mjs
for skill in .claude/skills/*/SKILL.md; do
  test ".agents/${skill#.claude/}" -ef "$skill" || { echo "Missing Codex link for $skill"; exit 1; }
done
hooks="$(jq -er '.hooks.PreToolUse[] | select(.matcher=="Bash") | .hooks[].command' .codex/hooks.json)"
diff -u <(jq -r '.hooks.PreToolUse[].hooks[].command' .claude/settings.json | sed 's/\$CLAUDE_PROJECT_DIR/$(git rev-parse --show-toplevel)/g') <(echo "$hooks")
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
check_roles() {
  local root="$1" role body description
  for role in engineer verifier plan-reviewer; do
    body="$root/.claude/agents/$role.md"
    [[ -s "$body" ]] || return 1
    awk -v role="$role" '
      NR == 1 && $0 != "---" { exit 1 }
      $0 == "---" { section++; next }
      section == 1 && $0 == "name: " role { named=1 }
      section == 2 && NF { content=1 }
      END { if (!named || !content) exit 1 }
    ' "$body" || return 1
    description="$(sed -n 's/^description: //p' "$body")"
    [[ -n "$description" ]] || return 1
    {
      printf 'name = "%s"\n' "$role"
      printf 'description = "%s"\n' "$description"
      printf 'developer_instructions = "Read and follow the Markdown body of .claude/agents/%s.md before acting. Ignore Claude frontmatter. Stop if unavailable."\n' "$role"
    } | diff -u "$root/.codex/agents/$role.toml" - || return 1
  done
}
check_roles . || { echo "Check Claude and Codex role mappings"; exit 1; }
test "$(readlink .agents/skills/parallel-build)" = ../../.claude/skills/parallel-build
test -s .claude/skills/parallel-build/SKILL.md
test -s .claude/skills/parallel-build/project.md
grep -Fxq 'disable-model-invocation: true' .claude/skills/parallel-build/SKILL.md
grep -Fxq '  allow_implicit_invocation: false' .claude/skills/parallel-build/agents/openai.yaml
mkdir -p "$scratch/.codex/agents" "$scratch/.claude/agents"
cp .claude/agents/*.md "$scratch/.claude/agents/"
cp .codex/agents/*.toml "$scratch/.codex/agents/"
printf '\n' >> "$scratch/.claude/agents/engineer.md"
check_roles "$scratch"
cp "$scratch/.codex/agents/engineer.toml" "$scratch/.codex/agents/verifier.toml"
if check_roles "$scratch" >/dev/null 2>&1; then
  echo "Broken verifier mapping accepted"
  exit 2
fi
git init -q "$scratch/hooks"
mkdir "$scratch/hooks/subdir"
ln -s "$PWD/.claude" "$scratch/hooks/.claude"
cd "$scratch/hooks/subdir"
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
echo "Shared roles, skills and Codex shell hooks verified"
