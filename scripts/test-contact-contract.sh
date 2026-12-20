#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cases="$(cat scripts/contact-phone-cases.json)"
docker exec -i supabase_db_SwimSync psql -XAtq -U postgres -d postgres -v ON_ERROR_STOP=1 \
  -v contact_cases="$cases" < scripts/rehearse-contact-phones.sql
echo "Contact validation and rollback passed"
