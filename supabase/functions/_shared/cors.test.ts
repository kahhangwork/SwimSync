// Pure unit tests for _shared/cors.ts (withCors). No stack needed; run by
// generate-invoices/test.sh alongside the others. A local stack cannot prove CORS
// (its gateway answers preflight itself), so these tests and the prod probes in
// docs/plans/SUPABASE_CLI_V3_PLAN.md step 21 are the whole proof.

import { assert, assertEquals } from "jsr:@std/assert@1";
import { ALLOWED_HEADERS, withCors } from "./cors.ts";

const URL_ = "http://127.0.0.1:54321/functions/v1/package-emails";

function fakeHandler() {
  const calls: Request[] = [];
  const handler = (req: Request) => {
    calls.push(req);
    return new Response(JSON.stringify({ sent: false, reason: "bad request" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  };
  return { calls, handler };
}

function req(method: string, origin?: string): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (origin !== undefined) headers.set("Origin", origin);
  return new Request(URL_, { method, headers, body: method === "POST" ? "{}" : undefined });
}

const ECHOED = [
  "https://admin.swimsync.sg",
  "https://swimsync.sg",
  "https://www.swimsync.sg",
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:3100",
  "http://localhost:8081",
  "http://localhost:8082",
  "http://127.0.0.1:8081",
];
const REFUSED = [
  "https://admin.swimsync.sg.evil.com",
  "https://evil.com",
  "http://swimsync.sg", // http, not https
  "https://admin.swimsync.sg/path",
  "null",
];

for (const origin of ECHOED) {
  Deno.test(`cors: ${origin} is echoed on the preflight and on the POST`, async () => {
    const { handler } = fakeHandler();
    const wrapped = withCors(handler);
    const pre = await wrapped(req("OPTIONS", origin));
    assertEquals(pre.headers.get("Access-Control-Allow-Origin"), origin);
    const post = await wrapped(req("POST", origin));
    assertEquals(post.headers.get("Access-Control-Allow-Origin"), origin);
  });
}

for (const origin of REFUSED) {
  Deno.test(`cors: ${origin} gets NO Allow-Origin, and is not refused`, async () => {
    const { calls, handler } = fakeHandler();
    const res = await withCors(handler)(req("POST", origin));
    assertEquals(res.headers.get("Access-Control-Allow-Origin"), null);
    assertEquals(res.status, 400); // the handler's answer, untouched
    assertEquals(calls.length, 1);
  });
}

Deno.test("cors: OPTIONS → 204, null body, handler NOT called, every header present", async () => {
  const { calls, handler } = fakeHandler();
  const res = await withCors(handler)(req("OPTIONS", "https://admin.swimsync.sg"));
  assertEquals(res.status, 204);
  assertEquals(res.body, null);
  assertEquals(calls.length, 0);
  const allowHeaders = (res.headers.get("Access-Control-Allow-Headers") ?? "").split(/,\s*/);
  for (const h of ["authorization", "x-client-info", "apikey", "content-type"]) {
    assert(allowHeaders.includes(h), `Allow-Headers is missing ${h}`);
  }
  const methods = res.headers.get("Access-Control-Allow-Methods") ?? "";
  assert(methods.includes("POST") && methods.includes("OPTIONS"), methods);
  assert((res.headers.get("Vary") ?? "").includes("Origin"));
});

Deno.test("cors: POST keeps the handler's status, body and headers, plus CORS", async () => {
  const { calls, handler } = fakeHandler();
  const res = await withCors(handler)(req("POST", "https://swimsync.sg"));
  assertEquals(calls.length, 1);
  assertEquals(res.status, 400);
  assertEquals(await res.json(), { sent: false, reason: "bad request" });
  assertEquals(res.headers.get("Content-Type"), "application/json");
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "https://swimsync.sg");
  assertEquals(res.headers.get("Access-Control-Allow-Headers"), ALLOWED_HEADERS);
});

Deno.test("cors: a POST with no Origin (native app, curl, server route) runs as before", async () => {
  const { calls, handler } = fakeHandler();
  const res = await withCors(handler)(req("POST"));
  assertEquals(calls.length, 1);
  assertEquals(res.status, 400);
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), null);
});

Deno.test("cors: an async handler is awaited", async () => {
  const res = await withCors(async () => new Response("ok", { status: 200 }))(
    req("POST", "https://admin.swimsync.sg"),
  );
  assertEquals(res.status, 200);
  assertEquals(await res.text(), "ok");
  assertEquals(res.headers.get("Access-Control-Allow-Origin"), "https://admin.swimsync.sg");
});
