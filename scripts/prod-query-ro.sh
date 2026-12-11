#!/usr/bin/env bash
# Read-only SQL against PRODUCTION (the linked project).
#
#   scripts/prod-query-ro.sh "select count(*) from students"
#
# The guard is Postgres, not a keyword filter: `--read-only` runs the query as
# `supabase_read_only_user` inside a READ ONLY transaction, so any write —
# including one hidden inside a CTE or a function call — is refused by the
# database. A single statement only: the `;` check below keeps it that way.
# Not a guard against dblink/postgres_fdw, which open their own connection.
#
# History: until 2026-12-11 (CLI v2) the guard was a `SET TRANSACTION READ ONLY;`
# prefix run as `postgres` (proven 2026-10-05: `create temp table` → 25006). It had
# to be SET TRANSACTION, not SET SESSION CHARACTERISTICS — the Management API runs
# the whole string as ONE transaction, so a session setting applied only to the
# NEXT one and reported transaction_read_only = off, silently.
#
# CLI v3 (2026-12-11):
#   • `--remote` names production. v3 runs a bare `db query` against the LOCAL
#     stack. It goes LAST, after the SQL argument (v3 migration guide).
#   • `--read-only` — proven 2026-12-11: transaction_read_only = on,
#     default_transaction_read_only = on, rolbypassrls = true (so RLS cannot
#     undercount: parent_packages 2 / credit_notes 0, the same as via `postgres`).
#     It is also the only way a hosted `db query` runs without a confirmation
#     prompt, which a non-interactive shell cannot answer. It refuses any
#     statement but SELECT/WITH/VALUES/TABLE/SHOW/EXPLAIN — which is why the old
#     SET prefix is gone (GOTCHAS §7.407).
#   • NEVER "fix" a refusal by dropping `--read-only` (or adding `--yes`): that
#     runs as `postgres` with writes allowed.
set -euo pipefail

sql="${1:-}"
if [[ -z "$sql" ]]; then
  echo "usage: $0 \"<one SELECT statement>\"" >&2
  exit 2
fi
if [[ "$sql" == *";"* ]]; then
  echo "refused: one statement only (no ';')" >&2
  exit 2
fi

cd "$(dirname "$0")/.."
exec supabase db query --read-only "$sql" --remote
