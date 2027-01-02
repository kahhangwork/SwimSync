#!/usr/bin/env bash
set -euo pipefail
[[ -n "${WORKERS_CI_COMMIT_SHA:-}" && "$(uname)" == Linux ]] || { echo "✗ this runs in Cloudflare's build, never on a Mac. Push to main through /deploy" >&2; exit 1; }
WRANGLER=(npx --yes wrangler@4.177.0)
SETTLE="${SETTLE_SECONDS:-60}"
COMMIT="$(git rev-parse --short=12 HEAD)"
record="$(mktemp)"
WRANGLER_OUTPUT_FILE_PATH="$record" "${WRANGLER[@]}" versions upload --message "$COMMIT"
id="$(node -e '
  const rows = require("fs").readFileSync(process.argv[1], "utf8").split("\n").filter(Boolean).map((row) => JSON.parse(row));
  process.stdout.write(rows.find((row) => row.type === "version-upload")?.version_id ?? "");
' "$record")"
[[ "$id" =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] || { echo "✗ the upload gave no version ID, so visitors stay on the old version" >&2; exit 1; }
echo "Uploaded $id. Visitors stay on the old version for ${SETTLE}s while its files spread"
sleep "$SETTLE"
"${WRANGLER[@]}" versions deploy "$id@100%" --message "$COMMIT" --yes
