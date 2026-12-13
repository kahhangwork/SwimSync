#!/usr/bin/env bash
set -euo pipefail
names=$1
out=$2
list=$(tr ',' '\n' <<<"$names" | sed "s/.*/'&'/" | paste -sd, -)
oids=${3:-}
if [[ -n "$oids" ]]; then where="p.oid in ($oids)"; else where="p.proname in ($list) and p.prosrc ~ '(--|/\\*)'"; fi
docker exec -i supabase_db_SwimSync psql -U postgres -X -A -t <<SQL > "$out"
select coalesce(jsonb_pretty(jsonb_agg(x order by x->>'proname', x->>'identity')), '[]') from (
  select jsonb_build_object(
    'oid', p.oid, 'proname', p.proname,
    'identity', pg_get_function_identity_arguments(p.oid),
    'arguments', pg_get_function_arguments(p.oid),
    'functiondef', pg_get_functiondef(p.oid),
    'md5', md5(pg_get_functiondef(p.oid)),
    'prosrc', p.prosrc,
    'prosecdef', p.prosecdef, 'proconfig', p.proconfig, 'provolatile', p.provolatile,
    'proisstrict', p.proisstrict, 'proleakproof', p.proleakproof, 'proparallel', p.proparallel,
    'procost', p.procost, 'prorows', p.prorows, 'prorettype', p.prorettype::regtype::text,
    'proacl', p.proacl::text, 'proowner', p.proowner::regrole::text,
    'comment', obj_description(p.oid, 'pg_proc'),
    'triggers', (select coalesce(jsonb_agg(jsonb_build_object('name', t.tgname, 'table', t.tgrelid::regclass::text, 'def', pg_get_triggerdef(t.oid)) order by t.tgname), '[]') from pg_trigger t where t.tgfoid = p.oid and not t.tgisinternal)
  ) x
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and $where
) s;
SQL
echo "$(jq length "$out") function(s) → $out"
