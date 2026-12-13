#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

offending() {
  python3 -I - "$@" <<'PY'
import re, sys
for path in sys.argv[1:]:
  s = re.sub(r'--[^\n]*', '', open(path).read())
  drops = {m.group(1) for m in re.finditer(r'(?i)\bDROP\s+FUNCTION\s+(?:IF\s+EXISTS\s+)?(?:public\.)?(\w+)', s)}
  for f in sorted(drops):
    if f.startswith('__'):
        continue
    if not re.search(r'(?i)\bCREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(?:public\.)?' + f + r'\s*\(', s):
        continue
    if re.search(r'(?i)\b(?:GRANT|REVOKE)\s[^;]*?\bON\s+FUNCTION\s+(?:public\.)?' + f + r'\s*\(', s):
        continue
    print(path + '\t' + f)
PY
}

canary="$(mktemp -t dropfn.XXXXXX)"; trap 'rm -f "$canary"' EXIT
printf '%s\n' 'DROP FUNCTION public.f(uuid);' 'CREATE FUNCTION public.f(p uuid) RETURNS int LANGUAGE sql AS $$ select 1 $$;' > "$canary"
[[ "$(offending "$canary" | cut -f2)" == "f" ]] || { echo "✗ check-migration-drop-fn canary: an ungranted re-create was not caught" >&2; exit 2; }
printf '%s\n' 'REVOKE ALL ON FUNCTION public.f(uuid) FROM PUBLIC;' 'GRANT EXECUTE ON FUNCTION public.f(uuid) TO authenticated;' >> "$canary"
[[ -z "$(offending "$canary")" ]] || { echo "✗ check-migration-drop-fn canary: a granted re-create was refused" >&2; exit 2; }

if (($# > 0)); then FILES=("$@"); else
  FILES=()
  while IFS= read -r f; do FILES+=("$ROOT/$f"); done < <(git -C "$ROOT" ls-files -- 'supabase/migrations/*.sql')
fi
((${#FILES[@]} >= 100 || $# > 0)) || { echo "✗ check-migration-drop-fn: scanned too few migrations" >&2; exit 2; }

hits=""
while IFS=$'\t' read -r f fn; do
  [[ -n "$fn" ]] && hits+="    ${f#"$ROOT"/}: $fn"$'\n'
done < <(offending "${FILES[@]}")
echo "scanned ${#FILES[@]} migrations"
if [[ -n "$hits" ]]; then
  echo "✗ DROP FUNCTION then CREATE with no GRANT/REVOKE for it in the same migration (§7.150):"
  printf '%s' "$hits"
  cat <<'MSG'
DROP destroys the function's grants; the re-created one is callable by NOBODY locally and, on the cloud,
by anon through the project's default privileges. Restate the grant triple next to the CREATE:
  REVOKE ALL ON FUNCTION public.<fn>(<args>) FROM PUBLIC, anon;
  GRANT EXECUTE ON FUNCTION public.<fn>(<args>) TO authenticated;
MSG
  exit 1
fi
echo "✓ every dropped-and-recreated function restates its grants"
