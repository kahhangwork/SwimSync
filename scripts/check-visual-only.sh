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

UI_PATHS='^(SwimChapterApp/app/.*|SwimChapterApp/features/[^/]+/ui/.*|SwimChapterApp/components/.*|SwimChapterAdmin/app/.*|SwimChapterAdmin/components/.*|SwimChapterApp/tailwind\.config\.js|SwimChapterAdmin/tailwind\.config\.ts|SwimChapterAdmin/app/globals\.css|brand/.*|SwimChapterApp/assets/.*|SwimChapterAdmin/public/.*|\.claude/skills/run-ui-playwright/drivers/[^/]+\.mjs|.*\.test\.tsx?|.*\.md|SwimChapterApp/\.db-any-allowance|SwimChapterAdmin/\.db-any-allowance)$'

DISPLAY_HELPERS='^(SwimChapterApp/features/mark-attendance/domain/scheduleFormat\.ts|SwimChapterApp/lib/statusTone\.ts|SwimChapterAdmin/lib/statusTone\.ts)$'

NEVER_VISUAL='^(SwimChapterApp/app/_layout\.tsx|SwimChapterApp/app/\(auth\)/.*|SwimChapterApp/app/(invoice|package)/.*|SwimChapterAdmin/app/(login|accept-invite|forgot-password|reset-password|api)/.*|SwimChapterAdmin/app/layout\.tsx|SwimChapterAdmin/components/(AuthGuard|RequiresTenant|PermissionsProvider|Sidebar)\.tsx|SwimChapterAdmin/lib/adminNav\.ts|SwimChapterAdmin/lib/classColours\.ts|.*/dao/.*|supabase/.*|.*[Ee]mail[^/]*\.ts|.*package(-lock)?\.json|.*/app\.json)$'

LOGIC_RE='supabase\.|\.from\(|\.rpc\(|fetch\(|router\.(push|replace|back)|use(Effect|State|Memo|Callback|Ref|Query)\b|await |signUp|signIn|auth\.|disabled=|enabled=|\.filter\(|\.sort\(|toSgDate|todayInSg|nowMinutesInSg|Alert\.alert'

REASONS=()
add() { REASONS+=("$1"); }

CHANGED="$(git diff --no-renames --name-only "$BASE" "$HEAD" | sed -E 's#^SwimSync(App|Admin|Docs)/#SwimChapter\1/#' | sort -u)"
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
  [[ "$f" =~ ^(SwimChapterApp|SwimChapterAdmin)/.*\.(ts|tsx|js|jsx)$ ]] || continue
  [[ "$f" =~ \.test\.tsx?$ ]] && continue
  while IFS= read -r line; do
    body="${line:1}"
    trimmed="$(sed -E 's/^[[:space:]]+//' <<<"$body")"
    [[ "$trimmed" =~ ^(//|\*|/\*|\{/\*) ]] && continue
    if grep -qE "$LOGIC_RE" <<<"$body"; then
      add "(c) logic pattern in $f: ${line:0:1}${trimmed:0:110}"
    fi
  done < <(git diff -U0 -M "$BASE" "$HEAD" -- "${f/#SwimChapter/SwimSync}" "$f" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' || true)
done <<<"$CHANGED"

sum_allowance() {
  { git show "$1:$2" 2>/dev/null || git show "$1:${2/#SwimChapter/SwimSync}"; } | awk '!/^#/ && NF >= 2 { s += $NF } END { print s + 0 }'
}
for a in SwimChapterApp/.db-any-allowance SwimChapterAdmin/.db-any-allowance; do
  before="$(sum_allowance "$BASE" "$a")"
  after="$(sum_allowance "$HEAD" "$a")"
  if ((after > before)); then
    add "(d) $a rose: $before -> $after"
  fi
done

for t in SwimChapterApp/tailwind.config.js SwimChapterAdmin/tailwind.config.ts; do
  if git diff -U0 -M "$BASE" "$HEAD" -- "${t/#SwimChapter/SwimSync}" "$t" | grep -E '^[+-]' | grep -vE '^(\+\+\+|---) ' | grep -E '\bcontent\b' >/dev/null; then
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
