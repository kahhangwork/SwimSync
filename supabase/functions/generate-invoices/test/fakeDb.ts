import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.110.2";
import type { Database } from "../../_shared/database.overrides.ts";

type Row = Record<string, unknown>;
type RpcHandler = (args: Row, token: string) => unknown;
export type Fixture = Record<string, Row[]>;

export const FAKE_URL = "http://fake-db.invalid";
export const SERVICE_KEY = "service-key";

function matches(row: Row, column: string, condition: string): boolean {
  if (column.includes(".")) {
    const [table, ...rest] = column.split(".");
    if (!row[table] || typeof row[table] !== "object" || Array.isArray(row[table])) throw new Error(`fakeDb: ${table} is not one linked row`);
    return matches(row[table] as Row, rest.join("."), condition);
  }
  const dot = condition.indexOf(".");
  const op = condition.slice(0, dot);
  const value = condition.slice(dot + 1);
  if (!(column in row)) throw new Error(`fakeDb: the fixture row has no ${column}`);
  if (op === "not") return !matches(row, column, value);
  if (op === "is" && value === "null") return row[column] === null;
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

function columnsOf(select: string): string[] {
  const out = [""];
  let depth = 0;
  for (const ch of select) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) out.push("");
    else out[out.length - 1] += ch;
  }
  return out;
}

function selected(row: Row, select: string): Row {
  return Object.fromEntries(columnsOf(select).map((part) => {
    const [, column, inner] = part.match(/^(\w+)(?:!\w+)?(?:\((.*)\))?$/) ?? [];
    if (!column) throw new Error(`fakeDb: cannot read the column ${part}`);
    if (!(column in row)) throw new Error(`fakeDb: the fixture row has no ${column}`);
    const cell = row[column];
    if (inner === undefined) return [column, cell];
    return [column, Array.isArray(cell) ? cell.map((r) => selected(r, inner)) : selected(cell as Row, inner)];
  }));
}

export function fakeBackend(
  fixture: Fixture,
  rpcs: Record<string, RpcHandler> = {},
  users: Record<string, string> = {},
) {
  const tables = structuredClone(fixture);
  const requests: string[] = [];

  const respond = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const req = new Request(input, init);
    const url = new URL(req.url);
    const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    requests.push(`${req.method} ${url.pathname}`);

    if (url.pathname === "/auth/v1/user") {
      return token in users
        ? Response.json({ id: users[token], aud: "authenticated" })
        : Response.json({ code: 401, msg: "invalid JWT" }, { status: 401 });
    }

    const name = url.pathname.replace("/rest/v1/", "");
    if (name.startsWith("rpc/")) {
      const handler = rpcs[name.slice(4)];
      if (!handler) throw new Error(`fakeDb: ${name} is not stubbed`);
      return Response.json(handler(await req.json(), token));
    }

    if (token !== SERVICE_KEY) throw new Error(`fakeDb: ${name} was read as the caller, not the service`);
    if (!(name in tables)) throw new Error(`fakeDb: table ${name} is not stubbed`);
    if (req.method === "POST") {
      tables[name].push(...[await req.json()].flat());
      return new Response(null, { status: 201 });
    }

    const found = tables[name].filter((row) =>
      [...url.searchParams].every(([key, value]) => {
        if (["select", "order", "limit"].includes(key)) return true;
        return key === "or" ? matchesAny(row, value) : matches(row, key, value);
      })
    );
    if (req.method === "PATCH") {
      const patch = await req.json();
      for (const row of found) Object.assign(row, patch);
      if (!url.searchParams.has("select")) return new Response(null, { status: 204 });
    } else if (req.method !== "GET") {
      throw new Error(`fakeDb: ${req.method} ${name} is not supported`);
    }

    const order = url.searchParams.get("order")?.replace(/\.asc$/, "");
    if (order) found.sort((a, b) => String(a[order]).localeCompare(String(b[order])));
    const rows = found
      .slice(0, Number(url.searchParams.get("limit") ?? found.length))
      .map((row) => selected(row, url.searchParams.get("select") ?? ""));
    if (req.headers.get("accept")?.includes("vnd.pgrst.object")) {
      return rows.length === 1
        ? Response.json(rows[0])
        : Response.json({ code: "PGRST116", details: `The result contains ${rows.length} rows` }, { status: 406 });
    }
    const range = rows.length ? `0-${rows.length - 1}` : "*";
    return Response.json(rows, { headers: { "content-range": `${range}/${found.length}` } });
  };

  return { respond, tables, requests };
}

export function fakeDb(
  fixture: Fixture,
  rpcs: Record<string, RpcHandler> = {},
): { db: SupabaseClient<Database>; tables: Fixture } {
  const { respond, tables } = fakeBackend(fixture, rpcs);
  const db = createClient<Database>(FAKE_URL, SERVICE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: respond as typeof fetch },
  });
  return { db, tables };
}
