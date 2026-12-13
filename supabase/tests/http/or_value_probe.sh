#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
eval "$(cd "$ROOT" && supabase status -o env)"

API_URL="$API_URL" SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" deno run --quiet --allow-net --allow-env --allow-read="$ROOT/SwimSyncAdmin/lib" - "$ROOT" <<'TS'
const root = Deno.args[0];
const { orIlike } = await import(`file://${root}/SwimSyncAdmin/lib/tableSearch.ts`);
const key = Deno.env.get("SERVICE_ROLE_KEY")!;

async function count(term: string): Promise<number> {
  const url = new URL(`${Deno.env.get("API_URL")}/rest/v1/profiles`);
  url.searchParams.set("select", "id");
  url.searchParams.set("or", `(${orIlike(["full_name", "email"], term)})`);
  const res = await fetch(url, { headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact", Range: "0-0" } });
  await res.body?.cancel();
  if (res.status >= 400) throw new Error(`or_value_probe: "${term}" → HTTP ${res.status}`);
  return Number(res.headers.get("content-range")?.split("/")[1]);
}

const all = await count("");
const fails: string[] = [];
if (!(all > 0)) fails.push(`the control matched ${all} profiles — the probe cannot see anything`);
for (const term of ["%", "_", "*", "\\", "%%", "a%z"]) {
  const n = await count(term);
  if (n !== 0) fails.push(`orIlike(…, ${JSON.stringify(term)}) matched ${n} of ${all} profiles — a wildcard escape did not survive PostgREST's unquoting; double the backslash (§7.217)`);
}
if (fails.length) {
  for (const f of fails) console.log(`✗ ${f}`);
  Deno.exit(1);
}
console.log(`✓ orIlike keeps % _ * \\ literal against real PostgREST (control: ${all} profiles)`);
TS
