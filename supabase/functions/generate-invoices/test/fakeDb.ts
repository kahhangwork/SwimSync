import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";

type Row = Record<string, unknown>;
type RpcHandler = (args: Row) => unknown;

function matches(row: Row, column: string, condition: string): boolean {
  const dot = condition.indexOf(".");
  const op = condition.slice(0, dot);
  const value = condition.slice(dot + 1);
  if (!(column in row)) throw new Error(`fakeDb: the fixture row has no ${column}`);
  const cell = String(row[column]);
  if (op === "eq") return cell === value;
  if (op === "gt") return cell > value;
  if (op === "in") {
    return value.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, "")).includes(cell);
  }
  throw new Error(`fakeDb: filter ${column}=${condition} is not supported`);
}

function matchesAny(row: Row, group: string): boolean {
  return group.slice(1, -1).split(",").some((part) => {
    const dot = part.indexOf(".");
    return matches(row, part.slice(0, dot), part.slice(dot + 1));
  });
}

function selected(row: Row, select: string): Row {
  return Object.fromEntries([...select.matchAll(/(\w+)(?:\(([^()]*)\))?/g)].map(([, column, inner]) => {
    if (!(column in row)) throw new Error(`fakeDb: the fixture row has no ${column}`);
    return [column, inner === undefined ? row[column] : selected(row[column] as Row, inner)];
  }));
}

export function fakeDb(
  fixture: Record<string, Row[]>,
  rpcs: Record<string, RpcHandler> = {},
): { db: SupabaseClient<Database>; tables: Record<string, Row[]> } {
  const tables = structuredClone(fixture);

  const respond = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const name = url.pathname.replace("/rest/v1/", "");

    if (name.startsWith("rpc/")) {
      const handler = rpcs[name.slice(4)];
      if (!handler) throw new Error(`fakeDb: ${name} is not stubbed`);
      return Response.json(handler(await req.json()));
    }

    if (!(name in tables)) throw new Error(`fakeDb: table ${name} is not stubbed`);
    const found = tables[name].filter((row) =>
      [...url.searchParams].every(([key, value]) => {
        if (["select", "order", "limit"].includes(key)) return true;
        return key === "or" ? matchesAny(row, value) : matches(row, key, value);
      })
    );
    if (req.method === "PATCH") {
      const patch = await req.json();
      for (const row of found) Object.assign(row, patch);
      return new Response(null, { status: 204 });
    }
    if (req.method !== "GET") throw new Error(`fakeDb: ${req.method} ${name} is not supported`);

    const order = url.searchParams.get("order")?.replace(/\.asc$/, "");
    if (order) found.sort((a, b) => String(a[order]).localeCompare(String(b[order])));
    const rows = found
      .slice(0, Number(url.searchParams.get("limit") ?? found.length))
      .map((row) => selected(row, url.searchParams.get("select") ?? ""));
    const range = rows.length ? `0-${rows.length - 1}` : "*";
    return Response.json(rows, { headers: { "content-range": `${range}/${found.length}` } });
  };

  const db = createClient<Database>("http://fake-db.invalid", "fake-key", {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: respond as typeof fetch },
  });
  return { db, tables };
}
