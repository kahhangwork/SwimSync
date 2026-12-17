#!/usr/bin/env bash
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
if [[ "${1:-}" == -h || "${1:-}" == --help ]]; then
  echo "usage: scripts/doc-sizes.sh [<base>]   bytes of each living document now, and at <base> (default: the last docs: commit)"
  exit 0
fi
BASE="${1:-$(git log -1 --format=%H --grep='^docs: /update-docs')}"
[[ -n "$BASE" ]] || { echo "✗ no earlier docs: /update-docs commit — name a base" >&2; exit 2; }
echo "since $(git log -1 --format='%h %cs' "$BASE")"
for f in HANDOVER.md PRD.md BACKLOG.md CLAUDE.md DESIGN.md docs/TESTING.md docs/DEPLOYMENT.md docs/ARCHITECTURE.md docs/SESSIONS.md; do
  now="$(wc -c <"$f" | tr -d ' ')"
  was="$(git show "$BASE:$f" 2>/dev/null | wc -c | tr -d ' ')"
  printf '%-24s %8d → %8d  %+d\n' "$f" "$was" "$now" "$((now - was))"
done
