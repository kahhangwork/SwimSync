#!/usr/bin/env bash
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
O="${OVERNIGHT:-$ROOT/scripts/overnight.sh}"
S="$(mktemp -d)"
trap 'rm -rf "$S"' EXIT
pass=0; fail=0
ok() { if [[ "$2" == "$3" ]]; then pass=$((pass+1)); else fail=$((fail+1)); printf 'FAIL %-55s want %s got %s\n' "$1" "$3" "$2"; fi; }

B=82800
ok "06:59 SGT -> 1 min to stop" "$(OVERNIGHT_NOW=$((B-60)) bash "$O" --deadline)" 60
ok "07:00 SGT -> next day" "$(OVERNIGHT_NOW=$B bash "$O" --deadline)" 86400
ok "07:01 SGT" "$(OVERNIGHT_NOW=$((B+60)) bash "$O" --deadline)" 86340
ok "22:00 SGT -> 9 h" "$(OVERNIGHT_NOW=$((B+54000)) bash "$O" --deadline)" 32400
ok "00:30 SGT -> 6.5 h" "$(OVERNIGHT_NOW=$((B+63000)) bash "$O" --deadline)" 23400

printf '\n\n' >"$S/q0"; printf 'a\nb\nc\nd\n' >"$S/q4"; printf 'a\n\nb\nc\n' >"$S/q3"
bash "$O" --queue "$S/q0" >/dev/null 2>&1; ok "empty queue refused" "$?" 2
bash "$O" --queue "$S/q4" >/dev/null 2>&1; ok "four items refused" "$?" 2
bash "$O" --queue "$S/missing" >/dev/null 2>&1; ok "missing queue refused" "$?" 2
ok "three items, blank line ignored" "$(bash "$O" --queue "$S/q3" | grep -c .)" 3

printf '# EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321\nEXPO_PUBLIC_SUPABASE_URL=https://x.supabase.co\n' >"$S/e1"
printf 'EXPO_PUBLIC_SUPABASE_URL=https://x.supabase.co\nEXPO_PUBLIC_SUPABASE_URL="http://127.0.0.1:54321"\n' >"$S/e2"
printf 'OTHER=http://127.0.0.1:54321\n' >"$S/e3"
bash "$O" --env-ok "$S/e1" EXPO_PUBLIC_SUPABASE_URL; ok "env: commented local line, active cloud line refused" "$?" 1
bash "$O" --env-ok "$S/e2" EXPO_PUBLIC_SUPABASE_URL; ok "env: last active line local passes" "$?" 0
bash "$O" --env-ok "$S/e3" EXPO_PUBLIC_SUPABASE_URL; ok "env: local URL under another key refused" "$?" 1

g() { git -C "$1" -c user.email=t@t -c user.name=t "${@:2}"; }
git init -q --bare "$S/origin.git"
git clone -q "$S/origin.git" "$S/r" 2>/dev/null
mkdir -p "$S/r/scripts/lib" "$S/r/features" "$S/r/docs" "$S/r/SwimChapterAdmin/app/(admin)/wages"
cp "$ROOT/scripts/check-unattended-scope.sh" "$S/r/scripts/"
cp "$ROOT/scripts/lib/billing-paths.txt" "$S/r/scripts/lib/"
cp "$ROOT/features/INDEX.tsv" "$S/r/features/"
touch "$S/r/docs/a.md" "$S/r/SwimChapterAdmin/app/(admin)/wages/page.tsx"
g "$S/r" add -A && g "$S/r" commit -qm base && g "$S/r" branch -M main && g "$S/r" push -q origin main 2>/dev/null
morning() { (cd "$S/r" && bash "$O" --morning >/dev/null 2>&1); echo $?; }

ok "morning with no overnight branch" "$(morning)" 0
g "$S/r" switch -qc overnight/1-docs main && echo x >"$S/r/docs/a.md" && g "$S/r" commit -qam docs
ok "morning passes a docs-only branch" "$(morning)" 0
g "$S/r" switch -qc overnight/2-wages main && echo x >"$S/r/SwimChapterAdmin/app/(admin)/wages/page.tsx" && g "$S/r" commit -qam w
ok "morning refuses a wages branch" "$(morning)" 1
g "$S/r" switch -q main && g "$S/r" branch -qD overnight/2-wages
g "$S/r" switch -qc overnight/3-self main
printf '#!/usr/bin/env bash\ncat >/dev/null; exit 0\n' >"$S/r/scripts/check-unattended-scope.sh"
echo x >"$S/r/SwimChapterAdmin/app/(admin)/wages/page.tsx"
g "$S/r" commit -qam "loosen the fence"
ok "morning uses main's check, not the branch's" "$(morning)" 1
g "$S/r" switch -q main
g "$S/r" branch -qD overnight/3-self
ok "morning clean again" "$(morning)" 0
g "$S/r" switch -qc overnight/20261218/4-nested main && echo y >"$S/r/SwimChapterAdmin/app/(admin)/wages/page.tsx" && g "$S/r" commit -qam n
g "$S/r" switch -q main
ok "morning checks a nested overnight branch" "$(morning)" 1
g "$S/r" branch -qD overnight/20261218/4-nested
g "$S/r" switch -qc overnight/5-newcheck main && printf '#!/usr/bin/env bash\n' >"$S/r/scripts/check-new-thing.sh" && g "$S/r" add -A && g "$S/r" commit -qm c
g "$S/r" switch -q main
ok "morning passes a branch that only adds a new check" "$(morning)" 0
g "$S/r" switch -q overnight/5-newcheck && echo x >>"$S/r/scripts/check-unattended-scope.sh" && g "$S/r" commit -qam m
g "$S/r" switch -q main
ok "morning refuses when that branch also edits a check" "$(morning)" 1
g "$S/r" branch -qD overnight/5-newcheck
g "$S/r" worktree add -q "$S/r/.claude/worktrees/overnight-x" -b overnight/x-base main 2>/dev/null
ok "morning removes a clean overnight worktree" "$(morning):$(git -C "$S/r" worktree list | grep -c overnight-x)" "0:0"
g "$S/r" worktree add -q "$S/r/.claude/worktrees/overnight-y" -b overnight/y-base main 2>/dev/null
echo z >"$S/r/.claude/worktrees/overnight-y/SwimChapterAdmin/app/(admin)/wages/page.tsx"
ok "morning refuses and keeps a worktree with uncommitted wages work" "$(morning):$(git -C "$S/r" worktree list | grep -c overnight-y)" "1:1"
g "$S/r" worktree remove --force "$S/r/.claude/worktrees/overnight-y"

g "$S/r" worktree add -q "$S/wt" -b side main 2>/dev/null
(cd "$S/r" && bash "$O" --preflight >/dev/null 2>"$S/err"); r=$?
ok "preflight refuses beside a sibling worktree" "$r:$(grep -c 'another worktree' "$S/err")" "2:1"
(cd "$S/wt" && bash "$O" --preflight >/dev/null 2>"$S/err"); r=$?
ok "preflight refuses inside a worktree" "$r:$(grep -c 'not a worktree' "$S/err")" "2:1"

echo "overnight: $pass passed, $fail failed"
((fail == 0))
