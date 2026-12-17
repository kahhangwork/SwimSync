
import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { emailCreatedInvoices, notifyGenerationBlocked, resendInvoiceEmail, retryUnsentInvoiceEmails } from "../domain/emailDelivery.ts";
import {
  newScenario,
  monthEnded,
  getInvoice,
  checkInvariants,
  unreadable,
  svc,
} from "./helpers.ts";



function resendStub(
  statusFor: (body: Record<string, string>) => number,
  calls?: Record<string, string>[]
): typeof fetch {
  const orig = globalThis.fetch;
  return ((url: string | URL | Request, init?: RequestInit) => {
    if (String(url).includes("api.resend.com")) {
      const body = JSON.parse((init?.body as string) ?? "{}");
      calls?.push(body);
      return Promise.resolve(
        new Response(JSON.stringify({ id: "e1" }), { status: statusFor(body) })
      );
    }
    return orig(url as string | URL | Request, init);
  }) as typeof fetch;
}

// deno-lint-ignore no-explicit-any
async function sentAtFor(db: any, invoiceId: string): Promise<string | null> {
  const { data } = await db
    .from("invoices")
    .select("invoice_email_sent_at")
    .eq("id", invoiceId)
    .single();
  return (data?.invoice_email_sent_at ?? null) as string | null;
}

Deno.test("invoice email: a successful send STAMPS invoice_email_sent_at", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  globalThis.fetch = resendStub(() => 200);
  try {
    const a = await s.addSession("2026-06-06"); await s.mark(a, "present");
    await s.completeMonth("2026-06");
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-06");
    assertEquals(await sentAtFor(s.db, inv!.id), null);

    await emailCreatedInvoices(s.db, res.created ?? [], { apiKey: "re_test" });
    assert(
      (await sentAtFor(s.db, inv!.id)) !== null,
      "a successful send must stamp invoice_email_sent_at"
    );
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("invoice email retry: a dropped send self-heals on a SEALED-month re-run, exactly once", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  let status = 500;
  globalThis.fetch = resendStub(() => status, calls);
  try {
    const a = await s.addSession("2026-06-06"); await s.mark(a, "present");
    await s.completeMonth("2026-06");
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-06");

    await emailCreatedInvoices(s.db, res.created ?? [], { apiKey: "re_test" });
    assertEquals(calls.length, 1);
    assertEquals(await sentAtFor(s.db, inv!.id), null);

    const res2 = await generateInvoices(s.db, {
      tenant_id: s.tenantId, billing_month: "2026-06", now: s.now,
    });
    assertEquals(res2.status, "already_complete");

    await s.db.from("invoices")
      .update({ invoice_email_claimed_at: new Date(Date.now() - 20 * 60_000).toISOString() })
      .eq("id", inv!.id).throwOnError();

    status = 200; calls.length = 0;
    const r1 = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-06", { apiKey: "re_test" });
    assertEquals(r1.emailsRetried, 1);
    assertEquals(calls.length, 1);
    assert((await sentAtFor(s.db, inv!.id)) !== null, "retry must stamp on success");

    calls.length = 0;
    const r2 = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-06", { apiKey: "re_test" });
    assertEquals(r2.emailsRetried, 0);
    assertEquals(calls.length, 0);
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("invoice email retry: a claim whose send is REFUSED (4xx) is released (stays retryable)", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-07") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  let status = 422;
  globalThis.fetch = resendStub(() => status, calls);
  try {
    const a = await s.addSession("2026-07-04"); await s.mark(a, "present");
    await s.completeMonth("2026-07");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-07", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-07");
    assertEquals(await sentAtFor(s.db, inv!.id), null);

    const r = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-07", { apiKey: "re_test" });
    assertEquals(r.emailsRetried, 0);
    assertEquals(calls.length, 1);
    assertEquals(
      await sentAtFor(s.db, inv!.id), null,
      "a failed retry must reset the stamp so a later run retries again"
    );

    status = 200; calls.length = 0;
    const r2 = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-07", { apiKey: "re_test" });
    assertEquals(r2.emailsRetried, 1);
    assert((await sentAtFor(s.db, inv!.id)) !== null);
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("invoice email retry: an already-stamped (backfilled) invoice is never re-emailed", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  globalThis.fetch = resendStub(() => 200, calls);
  try {
    const a = await s.addSession("2026-06-06"); await s.mark(a, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-06");

    await s.db.from("invoices")
      .update({ invoice_email_sent_at: new Date().toISOString() })
      .eq("id", inv!.id).throwOnError();

    const r = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-06", { apiKey: "re_test" });
    assertEquals(r.emailsRetried, 0);
    assertEquals(calls.length, 0, "a backfilled/sent invoice must not be re-emailed");
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("invoice email retry: concurrent runs send each invoice AT MOST once (atomic claim ⚠ RISK 1)", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-07") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  globalThis.fetch = resendStub(() => 200, calls);
  try {
    const a = await s.addSession("2026-07-04"); await s.mark(a, "present");
    await s.completeMonth("2026-07");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-07", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-07");
    assertEquals(await sentAtFor(s.db, inv!.id), null);

    const [r1, r2] = await Promise.all([
      retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-07", { apiKey: "re_test" }),
      retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-07", { apiKey: "re_test" }),
    ]);
    assertEquals(r1.emailsRetried + r2.emailsRetried, 1);
    assertEquals(calls.length, 1, "atomic claim must prevent a concurrent duplicate send");
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("invoice email retry: excludeIds holds this run's invoices out of the claim (⚠ RISK 5)", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  globalThis.fetch = resendStub(() => 200, calls);
  try {
    const a = await s.addSession("2026-06-06"); await s.mark(a, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-06");

    const r = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-06", {
      apiKey: "re_test", excludeIds: [inv!.id],
    });
    assertEquals(r.emailsRetried, 0);
    assertEquals(calls.length, 0);
    assertEquals(
      await sentAtFor(s.db, inv!.id), null,
      "an excluded invoice must be neither claimed nor sent"
    );
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

async function billAndRename(s: Awaited<ReturnType<typeof newScenario>>) {
  const a = await s.addSession("2026-06-06"); await s.mark(a, "present");
  await s.completeMonth("2026-06");
  const res = await generateInvoices(s.db, {
    tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-06", now: s.now,
  });
  const inv = await getInvoice(s.db, s.parentId, "2026-06");
  const { data: items } = await s.db.from("invoice_items").select("student_name").eq("invoice_id", inv!.id);
  const invoicedAs = items![0].student_name as string;
  assert(invoicedAs && invoicedAs.startsWith("Kid "), `expected a snapshotted name, got ${invoicedAs}`);
  await s.db.from("students").update({ full_name: "Renamed Entirely" }).eq("id", s.studentId).throwOnError();
  return { res, inv: inv!, invoicedAs };
}

function assertSnapshotName(html: string, invoicedAs: string, path: string) {
  assert(!html.includes("Renamed Entirely"), `${path} email shows live students.full_name, not the issued snapshot invoice_items.student_name (§7.155)`);
  assertStringIncludes(html, invoicedAs);
}

Deno.test("§7.155: the first send, the retry and the Resend all name the child as the invoice does", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  let status = 500;
  globalThis.fetch = resendStub(() => status, calls);
  try {
    const { res, inv, invoicedAs } = await billAndRename(s);

    await emailCreatedInvoices(s.db, res.created ?? [], { apiKey: "re_test" });
    assertEquals(calls.length, 1);
    assertSnapshotName(calls[0].html, invoicedAs, "first-send");

    await s.db.from("invoices")
      .update({ invoice_email_claimed_at: new Date(Date.now() - 20 * 60_000).toISOString() })
      .eq("id", inv.id).throwOnError();
    status = 422; calls.length = 0;
    await resendInvoiceEmail(s.db, inv.id, { apiKey: "re_test" });
    assertEquals(calls.length, 1);
    assertSnapshotName(calls[0].html, invoicedAs, "Resend");

    status = 200; calls.length = 0;
    await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-06", { apiKey: "re_test" });
    assertEquals(calls.length, 1);
    assertSnapshotName(calls[0].html, invoicedAs, "retry");
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("invoice email retry: unreadable or missing line items send nothing and claim nothing", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  globalThis.fetch = resendStub(() => 200, calls);
  try {
    const a = await s.addSession("2026-06-06"); await s.mark(a, "present");
    await s.completeMonth("2026-06");
    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2026-06", now: s.now,
    });
    const inv = await getInvoice(s.db, s.parentId, "2026-06");

    const unread = await retryUnsentInvoiceEmails(
      unreadable(s.db, "invoice_items"), s.tenantId, "2026-06", { apiKey: "re_test" },
    );
    assertEquals(unread.emailsRetried, 0);

    const { error } = await s.db.from("invoice_items").delete().eq("invoice_id", inv!.id);
    assertEquals(error, null, "fixture: the items are really gone");
    const missing = await retryUnsentInvoiceEmails(s.db, s.tenantId, "2026-06", { apiKey: "re_test" });
    assertEquals(missing.emailsRetried, 0);

    assertEquals(calls.length, 0, "an email with no line items would settle as sent");
    assertEquals(await sentAtFor(s.db, inv!.id), null);
  } finally { globalThis.fetch = orig; await s.teardown(); }
});

Deno.test("blocked notice: goes to the blocked business's staff, never another tenant's", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const b = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const orig = globalThis.fetch;
  const calls: Record<string, string>[] = [];
  globalThis.fetch = resendStub(() => 500, calls);
  try {
    const emailOf = async (profileId: string) =>
      (await a.db.from("profiles").select("email").eq("id", profileId).single()).data!.email as string;
    const { notified } = await notifyGenerationBlocked(
      a.db,
      "2026-06",
      [{ class_title: `Class ${a.tag}`, session_date: "2026-06-06", unmarked_student_count: 1 }],
      { apiKey: "re_test", tenantId: a.tenantId },
    );
    assertEquals(notified, 0, "every send was refused, so nothing is recorded in app_settings");
    const to = calls.map((c) => c.to);
    assert(to.includes(await emailOf(a.coachProfileId)), "the blocked business's coach is told");
    assert(!to.includes(await emailOf(b.coachProfileId)), "another business's coach is not");
  } finally {
    globalThis.fetch = orig;
    await b.teardown();
    await a.teardown();
  }
});
