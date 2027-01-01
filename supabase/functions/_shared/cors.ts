
const PROD_ORIGINS = new Set([
  "https://admin.swimchapter.com",
  "https://app.swimchapter.com",
  "https://admin.swimsync.sg",
  "https://swimsync.sg",
  "https://www.swimsync.sg",
]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);

export const ALLOWED_HEADERS = "authorization, x-client-info, apikey, content-type";
export const ALLOWED_METHODS = "POST, OPTIONS";

export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null;
  if (PROD_ORIGINS.has(url.origin)) return url.origin;
  if (url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname)) return url.origin;
  return null;
}

export function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": ALLOWED_HEADERS,
    "Access-Control-Allow-Methods": ALLOWED_METHODS,
    Vary: "Origin",
  };
  const allowed = allowedOrigin(origin);
  if (allowed) headers["Access-Control-Allow-Origin"] = allowed;
  return headers;
}

export function withCors(
  handler: (req: Request) => Response | Promise<Response>,
): (req: Request) => Promise<Response> {
  return async (req) => {
    const cors = corsHeaders(req.headers.get("Origin"));
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const res = await handler(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
