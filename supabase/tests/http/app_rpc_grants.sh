#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"

DB_CONTAINER="$(docker ps --format '{{.Names}}' | grep -xm1 'supabase_db_SwimSync' || true)"
[[ -n "$DB_CONTAINER" ]] || { echo "✗ app_rpc_grants: no running supabase_db_SwimSync container" >&2; exit 2; }

calls="$(git grep -hoE 'rpc\([[:space:]]*"[a-z_0-9]+"' -- 'SwimChapterApp/**/*.ts' 'SwimChapterApp/**/*.tsx' 'SwimChapterAdmin/**/*.ts' 'SwimChapterAdmin/**/*.tsx' ':!*.test.ts' ':!*.test.tsx' || true)"
multi="$(git grep -hA1 -E 'rpc\($' -- 'SwimChapterApp/**/*.ts' 'SwimChapterApp/**/*.tsx' 'SwimChapterAdmin/**/*.ts' 'SwimChapterAdmin/**/*.tsx' ':!*.test.ts' ':!*.test.tsx' | grep -oE '^[[:space:]]*"[a-z_0-9]+"' || true)"
names="$(printf '%s\n%s\n' "$calls" "$multi" | grep -oE '"[a-z_0-9]+"' | tr -d '"' | sort -u | paste -sd, -)"
n="$(tr ',' '\n' <<<"$names" | grep -c . || true)"
((n >= 50)) || { echo "✗ app_rpc_grants: found only $n RPC names in the apps — has the call shape changed?" >&2; exit 2; }

bad="$(docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "
  SELECT n.nm || CASE WHEN count(p.oid) = 0 THEN ' (no such function)' ELSE '' END
    FROM unnest(string_to_array('$names', ',')) AS n(nm)
    LEFT JOIN pg_proc p ON p.proname = n.nm AND p.pronamespace = 'public'::regnamespace
   GROUP BY n.nm
  HAVING NOT COALESCE(bool_or(has_function_privilege('authenticated', p.oid, 'EXECUTE')), false)
   ORDER BY 1")"

echo "checked $n RPC names called by the apps"
if [[ -n "$bad" ]]; then
  echo "✗ an app calls an RPC that authenticated cannot EXECUTE — typed, compiles, and fails 'permission denied' at runtime (§7.349):"
  sed 's/^/    /' <<<"$bad"
  echo "Grant it in its migration: GRANT EXECUTE ON FUNCTION public.<fn>(<args>) TO authenticated; (§7.87, §7.150)"
  exit 1
fi
echo "✓ every RPC the apps call is executable by authenticated"
