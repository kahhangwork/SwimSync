
import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { emailCreatedInvoices, retryUnsentInvoiceEmails } from "../domain/emailDelivery.ts";
import {
  newScenario,
  monthEnded,
  getInvoice,
  checkInvariants,
  svc,
} from "./helpers.ts";


Deno.test("result.created surfaces new invoices with line items (for emailing)", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-03") });
  try {
    const a = await s.addSession("2026-03-07"); await s.mark(a, "present");
    const b = await s.addSession("2026-03-14"); await s.mark(b, "present");
    const c = await s.addSession("2026-03-21"); await s.mark(c, "absent");
    await s.completeMonth("2026-03");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-03",
      now: s.now,
    });
    assertEquals(res.invoices_created, 1);
    assert(res.created, "created list should be present");
    assertEquals(res.created!.length, 1);

    const c0 = res.created![0];
    assertEquals(c0.parent_id, s.parentId);
    assertEquals(c0.billing_month, "2026-03");
    assertEquals(c0.net, 60);
    assertEquals(c0.items.length, 2);
    assert(c0.items.every((i) => i.amount === 30));
    assert(
      c0.items.every(
        (i) => typeof i.session_date === "string" && i.class_title.length > 0
      )
    );

    const res2 = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-03",
      now: s.now,
    });
    assertEquals(res2.invoices_created, 0);
    assertEquals((res2.created ?? []).length, 0);
  } finally {
    await s.teardown();
  }
});

Deno.test("emailCreatedInvoices: resolves recipients against the DB, no-ops without a key", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-04") });
  try {
    const a = await s.addSession("2026-04-04"); await s.mark(a, "present");
    await s.completeMonth("2026-04");
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-04",
      now: s.now,
    });
    assertEquals(res.invoices_created, 1);

    const out = await emailCreatedInvoices(s.db, res.created ?? [], { apiKey: undefined });
    assertEquals(out.emailsSent, 0);
  } finally {
    await s.teardown();
  }
});

Deno.test("emailCreatedInvoices: with a key, emails each invoice to the resolved parent", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-05") });
  const orig = globalThis.fetch;
  const resendCalls: Array<Record<string, string>> = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("api.resend.com")) {
      resendCalls.push(JSON.parse((init?.body as string) ?? "{}"));
      return Promise.resolve(new Response(JSON.stringify({ id: "e1" }), { status: 200 }));
    }
    return orig(url as string | URL | Request, init);
  }) as typeof fetch;
  try {
    const a = await s.addSession("2026-05-02"); await s.mark(a, "present");
    await s.completeMonth("2026-05");
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-05",
      now: s.now,
    });
    assertEquals(res.invoices_created, 1);

    const out = await emailCreatedInvoices(s.db, res.created ?? [], { apiKey: "re_test" });
    assertEquals(out.emailsSent, 1);
    assertEquals(resendCalls.length, 1);
    assertEquals(resendCalls[0].to, `parent-${s.tag}@test.local`);
    assertStringIncludes(resendCalls[0].subject, "May 2026");
    assertStringIncludes(resendCalls[0].html, `Parent ${s.tag}`);
    assertStringIncludes(resendCalls[0].html, `Kid ${s.tag}`);
  } finally {
    globalThis.fetch = orig;
    await s.teardown();
  }
});

Deno.test("due date: created + retried emails print the stored due_date (tenant on 7 days)", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-05") });
  const orig = globalThis.fetch;
  const resendCalls: Array<Record<string, string>> = [];
  globalThis.fetch = ((url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("api.resend.com")) {
      resendCalls.push(JSON.parse((init?.body as string) ?? "{}"));
      return Promise.resolve(new Response(JSON.stringify({ id: "e1" }), { status: 200 }));
    }
    return orig(url as string | URL | Request, init);
  }) as typeof fetch;
  try {
    const { error: upErr } = await s.db.from("tenants")
      .update({ invoice_payment_days: 7 }).eq("id", s.tenantId);
    assertEquals(upErr, null);

    const a = await s.addSession("2026-05-02"); await s.mark(a, "present");
    await s.completeMonth("2026-05");
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-05", now: s.now,
    });
    assertEquals(res.invoices_created, 1);

    const { data: row } = await s.db.from("invoices")
      .select("id, generated_at, due_date").eq("id", res.created![0].invoice_id).single();
    const sgDate = new Date(row!.generated_at).toLocaleDateString("en-CA", { timeZone: "Asia/Singapore" });
    const [y, m, d] = sgDate.split("-").map(Number);
    const expected = new Date(Date.UTC(y, m - 1, d + 7)).toISOString().slice(0, 10);
    assertEquals(row!.due_date, expected, "stored due date = SGT generated date + 7");
    assertEquals(res.created![0].due_date, row!.due_date, "result.created carries the stored date");

    const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
    const [ey, em, ed] = expected.split("-").map(Number);
    const label = `${ed} ${MONTHS[em - 1]} ${ey}`;

    await emailCreatedInvoices(s.db, res.created ?? [], {});
    assertEquals(resendCalls.length, 0);

    const r = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-05", { apiKey: "re_test" });
    assertEquals(r.emailsRetried, 1);
    assertEquals(resendCalls.length, 1);
    assertStringIncludes(resendCalls[0].html, "Please pay by");
    assertStringIncludes(resendCalls[0].html, `>${label}</strong>`);
  } finally {
    globalThis.fetch = orig;
    await s.teardown();
  }
});
