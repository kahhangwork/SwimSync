// withCors — CORS for the Edge Functions the apps call from a BROWSER with
// `supabase.functions.invoke` (credit-note-emails, package-emails).
//
// WHY (2026-12-11, docs/plans/SUPABASE_CLI_V3_PLAN.md F5): neither function
// answered a CORS preflight. On prod the OPTIONS reached the handler, `req.json()`
// failed, and it replied 400 with no CORS headers — so every browser call (admin
// panel, and the coach/parent web app) was refused by the browser before it was
// sent. Every caller is fire-and-forget, so nothing ever showed. Local runs never
// failed because the local gateway answers preflight itself with
// `Allow-Origin: *` — a local run CANNOT prove this file; the prod probes can.
//
// Contract:
//   • OPTIONS → 204, null body, CORS headers; the handler is NOT called.
//   • Anything else → the handler's own Response, unchanged, plus CORS headers.
//   • An unknown or missing Origin is never REFUSED — it just gets no
//     Allow-Origin. Native builds, curl and server routes send no Origin and
//     must behave exactly as before.
//
// Not for public-invoice / public-package: those take a bare fetch with
// content-type only, by design (GOTCHAS §7.264).
//
// ALLOWED_HEADERS mirrors supabase-js's published list,
// `@supabase/supabase-js/dist/cors.mjs` → SUPABASE_HEADERS (2.98.0). If a
// supabase-js bump adds a header there, add it here, or the browser refuses the
// call again — silently.

const PROD_ORIGINS = new Set([
  "https://admin.swimsync.sg",
  "https://swimsync.sg",
  "https://www.swimsync.sg",
]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1"]);

export const ALLOWED_HEADERS = "authorization, x-client-info, apikey, content-type";
export const ALLOWED_METHODS = "POST, OPTIONS";

/** The origin to echo, or null. Parsed, never prefix-matched:
 *  `https://admin.swimsync.sg.evil.com` must not pass. Loopback on ANY port —
 *  3001 (Next fallback), 3100 and 8082 (worktrees) are real dev origins. */
export function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return null;
  }
  if (url.origin !== origin) return null; // a path, credentials or trailing junk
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
    // A 204 must have a null body — Deno throws on anything else.
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    const res = await handler(req);
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
