#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

hits="$(python3 -I - fixtures-*.sql <<'PY'
import re, sys
for path in sys.argv[1:]:
    text = re.sub(r"--[^\n]*", "", open(path).read())
    line = 1
    for stmt in text.split(";"):
        if re.search(r"\bLIMIT\s+1\b", stmt, re.I) and not re.search(r"\bORDER\s+BY\b", stmt, re.I):
            at = line + stmt[: re.search(r"\bLIMIT\s+1\b", stmt, re.I).start()].count("\n")
            print(f"{path}:{at}: {' '.join(stmt.split())[:140]}")
        line += stmt.count("\n")
PY
)"

if [[ -n "$hits" ]]; then
  echo "✗ fixture LIMIT 1 with no ORDER BY in the same statement:"
  echo "$hits" | sed 's/^/    /'
  cat <<'MSG'

LIMIT 1 without ORDER BY has no defined row: it picks the wrong tenant the day a
second one exists (§7.73). Derive the id from the row you already hold —
  SELECT id, tenant_id INTO v_class, v_tenant FROM classes WHERE title = '…';
— or, where several rows can match, say which one with ORDER BY.
MSG
  exit 1
fi

echo "✓ every fixture LIMIT 1 names its row with ORDER BY"
