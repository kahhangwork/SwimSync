#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
eval "$(cd "$ROOT" && supabase status -o env)"

API_URL="$API_URL" SERVICE_ROLE_KEY="$SERVICE_ROLE_KEY" deno run --quiet --allow-net --allow-env --allow-read="$ROOT/SwimChapterAdmin/lib" - "$ROOT" <<'TS'
const root = Deno.args[0];
const { orIlike } = await import(`file://${root}/SwimChapterAdmin/lib/tableSearch.ts`);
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

const rest = `${Deno.env.get("API_URL")}/rest/v1/tenants`;
const headers = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const run = crypto.randomUUID().slice(0, 8);
const names = [
  { term: "50% off", name: `Probe 50% off ${run}`, near: `Probe 50x off ${run}` },
  { term: "Star*fish", name: `Probe Star*fish ${run}`, near: `Probe Star-fish ${run}` },
  { term: "Lane_4", name: `Probe Lane_4 ${run}`, near: `Probe Lane-4 ${run}` },
  { term: "East\\West", name: `Probe East\\West ${run}`, near: `Probe East-West ${run}` },
];
const rows = names.flatMap((n) => [n.name, n.near]).map((display_name, i) => ({
  id: crypto.randomUUID(), display_name, slug: `or-probe-${run}-${i}`, join_code: `ORPROBE-${run}-${i}`,
}));
try {
  const made = await fetch(rest, { method: "POST", headers, body: JSON.stringify(rows) });
  if (!made.ok) throw new Error(`or_value_probe: could not add the named rows → HTTP ${made.status} ${await made.text()}`);
  for (const { term, name } of names) for (const columns of [["display_name", "join_code"], ["display_name"]]) {
    const url = new URL(rest);
    url.searchParams.set("select", "display_name");
    url.searchParams.set("slug", `like.or-probe-${run}-*`);
    url.searchParams.set("or", `(${orIlike(columns, term)})`);
    const res = await fetch(url, { headers });
    const found = res.ok ? (await res.json()).map((r: { display_name: string }) => r.display_name) : [`HTTP ${res.status} ${await res.text()}`];
    if (found.length !== 1 || found[0] !== name) {
      fails.push(`searching ${columns.join(" and ")} for ${JSON.stringify(term)} should find only ${JSON.stringify(name)}, found ${JSON.stringify(found)}`);
    }
  }
} finally {
  const gone = await fetch(`${rest}?id=in.(${rows.map((r) => r.id).join(",")})`, { method: "DELETE", headers });
  if (!gone.ok) fails.push(`the probe's own rows were not removed → HTTP ${gone.status} ${await gone.text()}`);
}
if (fails.length) {
  for (const f of fails) console.log(`✗ ${f}`);
  Deno.exit(1);
}
console.log(`✓ orIlike keeps % _ * \\ literal against real PostgREST, and finds a name that holds one (control: ${all} profiles)`);
TS
