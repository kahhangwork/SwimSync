#!/usr/bin/env bash
# B6 = closure of (triggers on tables the billing engine queries) ∪ (RPCs named in billing-path files), over prosrc.
# Read-only against the LOCAL DB. Usage: b6.sh <outdir>
set -euo pipefail
OUT=$1
RX='^(supabase/functions/(generate-invoices|_shared|public-invoice|credit-note-emails)/|supabase/config\.toml$|SwimSyncAdmin/app/api/(generate-invoices|resend-invoice-email)/|SwimSyncAdmin/app/\(admin\)/(invoices|credit-notes|packages|lessons|attendance)/|SwimSyncAdmin/lib/(billingMonths|invoiceTag|packageCoverage)\.ts$|SwimSyncApp/app/invoice/|SwimSyncApp/features/(mark-attendance|billing|invoice-detail)/|Swim(SyncApp|SyncAdmin)/lib/(attendance(Completeness|Payload|SaveError|Window)|creditNoteEmail|markableFloor|lessonDates)\.ts$)'
git ls-files | grep -E "$RX" > "$OUT/billing_files.txt"
tr '\n' '\0' < "$OUT/billing_files.txt" | xargs -0 grep -hoE "\.rpc\(\s*['\"][a-z_0-9]+['\"]" | grep -oE "[a-z_0-9]+['\"]$" | tr -d "'\"" | sort -u > "$OUT/billing_rpcs.txt"
grep -rhoE "\.from\(\s*['\"][a-z_0-9]+['\"]" supabase/functions/generate-invoices supabase/functions/_shared supabase/functions/public-invoice supabase/functions/credit-note-emails | grep -oE "[a-z_0-9]+['\"]$" | tr -d "'\"" | sort -u > "$OUT/engine_tables.txt"
T=$(sed "s/.*/'&'/" "$OUT/engine_tables.txt" | paste -sd, -)
R=$(sed "s/.*/'&'/" "$OUT/billing_rpcs.txt" | paste -sd, -)
docker exec -i supabase_db_SwimSync psql -U postgres -X -A -F'|' <<SQL > "$OUT/b6.out"
begin read only;
with recursive
fns as (select p.oid, p.proname, p.prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind in ('f','p')),
seed as (
  select f.oid, 'trigger:'||c.relname as why from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    join fns f on f.oid=t.tgfoid where n.nspname='public' and not t.tgisinternal and c.relname in ($T)
  union select f.oid, 'rpc' from fns f where f.proname in ($R)
),
clo(oid, why) as (
  select oid, why from seed
  union
  select g.oid, 'called-by:'||f.proname from clo join fns f on f.oid=clo.oid join fns g on g.oid<>f.oid and f.prosrc ~ ('\m'||g.proname||'\M')
)
select f.proname, (f.prosrc ~ '(--|/\*)') as commented, string_agg(distinct split_part(clo.why,':',1),',') as via
from clo join fns f on f.oid=clo.oid group by f.proname, f.prosrc order by 1;
rollback;
SQL
echo "B6: $(awk -F'|' 'NF==3 && $1!="proname"' "$OUT/b6.out" | wc -l) functions, $(awk -F'|' 'NF==3 && $2=="t"' "$OUT/b6.out" | wc -l) commented"
