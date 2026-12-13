#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CUTOFF=20261213000500

offending() {
  python3 -I - "$@" <<'PY'
import re, sys
for path in sys.argv[1:]:
    s = re.sub(r'--[^\n]*', '', open(path).read())
    for m in re.finditer(r'(?i)\bDROP\s+COLUMN\s+(?!IF\s+EXISTS\b)("?\w+"?)', s):
        print(path + '\t' + m.group(1))
PY
}

canary="$(mktemp -t dropcol.XXXXXX)"; trap 'rm -f "$canary"' EXIT
printf '%s\n' 'ALTER TABLE public.t DROP COLUMN c;' > "$canary"
[[ "$(offending "$canary" | cut -f2)" == "c" ]] || { echo "✗ check-migration-drop-column canary: a bare DROP COLUMN was not caught" >&2; exit 2; }
printf '%s\n' 'ALTER TABLE public.t DROP COLUMN IF EXISTS c;' '-- DROP COLUMN d' > "$canary"
[[ -z "$(offending "$canary")" ]] || { echo "✗ check-migration-drop-column canary: IF EXISTS or a comment was refused" >&2; exit 2; }

if (($# > 0)); then FILES=("$@"); else
  FILES=()
  while IFS= read -r f; do
    ts="${f##*/}"; ts="${ts%%_*}"
    [[ "$ts" =~ ^[0-9]{14}$ ]] || { echo "✗ check-migration-drop-column: unparseable migration name $f" >&2; exit 2; }
    ((10#$ts > 10#$CUTOFF)) && FILES+=("$ROOT/$f")
  done < <(git -C "$ROOT" ls-files -- 'supabase/migrations/*.sql')
fi

((${#FILES[@]})) || { echo "✓ no migration newer than $CUTOFF to check"; exit 0; }

hits="$(offending "${FILES[@]}")"
if [[ -n "$hits" ]]; then
  echo "✗ DROP COLUMN without IF EXISTS in a new migration (§7.185):"
  echo "$hits" | sed "s|^$ROOT/||; s|\t|: |; s|^|    |"
  cat <<'MSG'

A column can exist on one database and not the other — created by no migration
(tenants.suspend), or already dropped — so a bare DROP COLUMN breaks `db reset` or
errors on prod. Write DROP COLUMN IF EXISTS, and check information_schema on both.
MSG
  exit 1
fi
echo "✓ ${#FILES[@]} new migration(s): every DROP COLUMN says IF EXISTS"
