#!/usr/bin/env bash

set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if (($# != 2)); then
  echo "usage: $0 <base> <head>" >&2
  exit 2
fi
BASE="$1"
HEAD="$2"
git rev-parse --verify -q "$BASE^{commit}" >/dev/null || { echo "check-visual-only: bad base '$BASE'" >&2; exit 2; }
git rev-parse --verify -q "$HEAD^{commit}" >/dev/null || { echo "check-visual-only: bad head '$HEAD'" >&2; exit 2; }

UI_PATHS='^(SwimSyncApp/app/.*|SwimSyncApp/features/[^/]+/ui/.*|SwimSyncApp/components/.*|SwimSyncAdmin/app/.*|SwimSyncAdmin/components/.*|SwimSyncApp/tailwind\.config\.js|SwimSyncAdmin/tailwind\.config\.ts|SwimSyncAdmin/app/globals\.css|brand/.*|SwimSyncApp/assets/.*|SwimSyncAdmin/public/.*|\.claude/skills/run-ui-playwright/drivers/[^/]+\.mjs|.*\.test\.tsx?|.*\.md|SwimSyncApp/\.db-any-allowance|SwimSyncAdmin/\.db-any-allowance)$'

DISPLAY_HELPERS='^(SwimSyncApp/features/mark-attendance/domain/scheduleFormat\.ts|SwimSyncApp/lib/statusTone\.ts|SwimSyncAdmin/lib/statusTone\.ts)$'

NEVER_VISUAL='^(SwimSyncApp/app/_layout\.tsx|SwimSyncApp/app/\(auth\)/.*|SwimSyncApp/app/(invoice|package)/.*|SwimSyncAdmin/app/(login|accept-invite|forgot-password|reset-password|api)/.*|SwimSyncAdmin/app/layout\.tsx|SwimSyncAdmin/components/(AuthGuard|RequiresTenant|PermissionsProvider|Sidebar)\.tsx|SwimSyncAdmin/lib/adminNav\.ts|SwimSyncAdmin/lib/classColours\.ts|.*/dao/.*|supabase/.*|.*[Ee]mail[^/]*\.ts|.*package(-lock)?\.json|.*/app\.json)$'

LOGIC_RE='supabase\.|\.from\(|\.rpc\(|fetch\(|router\.(push|replace|back)|use(Effect|State|Memo|Callback|Ref|Query)\b|await |signUp|signIn|auth\.|disabled=|enabled=|\.filter\(|\.sort\(|toSgDate|todayInSg|nowMinutesInSg|Alert\.alert'

REASONS=()
add() { REASONS+=("$1"); }

CHANGED="$(git diff --no-renames --name-only "$BASE" "$HEAD")"
if [[ -z "$CHANGED" ]]; then
  echo "check-visual-only: no changes between $BASE and $HEAD" >&2
  exit 2
fi

while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  if [[ "$f" =~ $NEVER_VISUAL ]]; then
    add "(b) never-visual path: $f"
  elif ! [[ "$f" =~ $UI_PATHS || "$f" =~ $DISPLAY_HELPERS ]]; then
    add "(a) outside the UI paths: $f"
  fi
done <<<"$CHANGED"

while IFS= read -r f; do
  [[ -z "$f" ]] && continue
  [[ "$f" =~ ^(SwimSyncApp|SwimSyncAdmin)/.*\.(ts|tsx|js|jsx)$ ]] || continue
  [[ "$f" =~ \.test\.tsx?$ ]] && continue
  while IFS= read -r line; do
    body="${line:1}"
    trimmed="$(sed -E 's/^[[:space:]]+//' <<<"$body")"
    [[ "$trimmed" =~ ^(//|\*|/\*|\{/\*) ]] && continue
    if grep -qE "$LOGIC_RE" <<<"$body"; then
      add "(c) logic pattern in $f: ${line:0:1}${trimmed:0:110}"
    fi
  done < <(git diff -U0 "$BASE" "$HEAD" -- "$f" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' || true)
done <<<"$CHANGED"

sum_allowance() {
  git show "$1:$2" 2>/dev/null | awk '!/^#/ && NF >= 2 { s += $NF } END { print s + 0 }'
}
for a in SwimSyncApp/.db-any-allowance SwimSyncAdmin/.db-any-allowance; do
  before="$(sum_allowance "$BASE" "$a")"
  after="$(sum_allowance "$HEAD" "$a")"
  if ((after > before)); then
    add "(d) $a rose: $before -> $after"
  fi
done

for t in SwimSyncApp/tailwind.config.js SwimSyncAdmin/tailwind.config.ts; do
  if git diff -U0 "$BASE" "$HEAD" -- "$t" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' | grep -E '\bcontent\b' >/dev/null; then
    add "(e) Tailwind content key changed: $t"
  fi
done

if ((${#REASONS[@]} == 0)); then
  echo "VISUAL-ONLY ($BASE..$HEAD, $(wc -l <<<"$CHANGED" | tr -d ' ') files)"
  exit 0
fi
echo "NOT VISUAL-ONLY ($BASE..$HEAD):"
for r in "${REASONS[@]}"; do
  echo "  $r"
done
exit 1
