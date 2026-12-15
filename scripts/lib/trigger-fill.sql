with c as (
  select regexp_replace(regexp_replace(regexp_replace(p.prosrc,
           '/\*.*?\*/', ' ', 'g'),
           '--[^\n]*', ' ', 'g'),
           '''([^'']|'''')*''', ' ', 'g') as src
    from pg_trigger t join pg_proc p on p.oid = t.tgfoid
   where t.tgrelid = to_regclass('public.' || :'tbl') and not t.tgisinternal
     and t.tgenabled in ('O', 'A') and t.tgqual is null
     and (t.tgtype & 7) = 7
)
select case
  when not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || :'tbl')
                     and a.attname = :'col' and a.attnum > 0 and not a.attisdropped) then 'no-column'
  when not (select a.attnotnull from pg_attribute a where a.attrelid = to_regclass('public.' || :'tbl')
              and a.attname = :'col') then 'nullable'
  when exists (select 1 from c
                where c.src ~* ('(^|[^a-z_.])new\.' || :'col' || '\s*:=\s*(?!\s|null\M)')
                   or c.src ~* ('into\s+(strict\s+)?(new\.[a-z_]+\s*,\s*)*new\.' || :'col' || '([^a-z_]|$)'))
    then 'ok'
  else 'no-trigger' end;
