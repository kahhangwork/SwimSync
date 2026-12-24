import { assertEquals } from "jsr:@std/assert@1";
import { previousBillingMonth } from "../dates.ts";
import { getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

type Handler = (req: Request) => Response | Promise<Response>;
type Send = { to: string | string[]; runsRecorded: number };

const ENV = {
  SUPABASE_SERVICE_ROLE_KEY: Deno.env.get("SERVICE_ROLE_KEY")!,
  CRON_SECRET: "monthly-run-secret",
  RESEND_API_KEY: "re_test",
  INVOICE_EMAILS: "on",
};

async function monthlyRunHandler(): Promise<Handler> {
  let handler: Handler | undefined;
  const serve = Deno.serve;
  Object.defineProperty(Deno, "serve", {
    configurable: true, writable: true, value: (h: Handler) => { handler = h; },
  });
  try {
    await import("../index.ts");
  } finally {
    Object.defineProperty(Deno, "serve", { configurable: true, writable: true, value: serve });
  }
  return handler!;
}

async function recordedRuns(s: Scenario) {
  const { data } = await s.db.from("billing_runs")
    .select("status, sealed, invoices_created, mode")
    .eq("tenant_id", s.tenantId).order("ran_at").throwOnError();
  return data!;
}

Deno.test("monthly run, end to end: billed, recorded before any email, and an unsent email goes out next time, once", async () => {
  const month = previousBillingMonth(new Date());
  const s = await newScenario({ price: 30, dayOfWeek: "saturday", billing: monthEnded(month) });
  const realFetch = globalThis.fetch;
  const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, Deno.env.get(k)]));
  const sends: Send[] = [];
  let resendIsUp = false;
  try {
    await s.completeMonth(month);
    const { data: lessons } = await s.db.from("lesson_sessions").select("id").eq("class_id", s.classId).throwOnError();
    for (const l of lessons!) await s.mark(l.id, "present");

    for (const [k, v] of Object.entries(ENV)) Deno.env.set(k, v);
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (!String(url).includes("api.resend.com")) return await realFetch(url, init);
      sends.push({ to: JSON.parse(init!.body as string).to, runsRecorded: (await recordedRuns(s)).length });
      return Response.json({ id: "email-1" }, { status: resendIsUp ? 200 : 429 });
    }) as typeof fetch;

    const handler = await monthlyRunHandler();
    const run = async () => {
      const res = await handler(new Request("http://edge.invalid/generate-invoices", {
        method: "POST",
        headers: { Authorization: `Bearer ${ENV.CRON_SECRET}` },
        body: JSON.stringify({ mode: "manual", tenant_id: s.tenantId, billing_month: month }),
      }));
      assertEquals(res.status, 200);
      return await res.json();
    };

    const first = await run();
    assertEquals([first.invoices_created, first.sealed, first.emails_sent, first.emails_retried], [1, true, 0, 0]);
    const invoice = await getInvoice(s.db, s.parentId, month);
    assertEquals(invoice!.gross, 30 * lessons!.length);
    assertEquals(await recordedRuns(s), [{ status: first.status, sealed: true, invoices_created: 1, mode: "manual" }]);
    assertEquals(sends.map((e) => e.runsRecorded), [1], "one try, made after the run is on record");

    sends.length = 0;
    resendIsUp = true;
    const second = await run();
    assertEquals([second.invoices_created ?? 0, second.emails_sent, second.emails_retried, sends.length], [0, 0, 1, 1]);
    const { data: owner } = await s.db.from("parents").select("profiles(email)").eq("id", s.parentId).single().throwOnError();
    assertEquals([sends[0].to].flat(), [(owner as unknown as { profiles: { email: string } }).profiles.email]);

    const third = await run();
    assertEquals([third.emails_sent, third.emails_retried, sends.length], [0, 0, 1], "a sent email is never sent again");
    assertEquals((await getInvoice(s.db, s.parentId, month))!.id, invoice!.id);
  } finally {
    globalThis.fetch = realFetch;
    for (const [k, v] of Object.entries(before)) v === undefined ? Deno.env.delete(k) : Deno.env.set(k, v);
    await s.db.from("billing_runs").delete().eq("tenant_id", s.tenantId);
    await s.teardown();
  }
});
