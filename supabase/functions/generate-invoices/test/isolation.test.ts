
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
  svcSeeingOnly,
} from "./helpers.ts";



Deno.test("two tenants bill independently; neither sees the other's lessons", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2026-09") });
  const b = await newScenario({ price: 50, billing: monthEnded("2026-09") });
  try {
    const sa = await a.addSession("2026-09-05"); await a.mark(sa, "present");
    await a.completeMonth("2026-09");
    const sb = await b.addSession("2026-09-06"); await b.mark(sb, "present");
    await b.completeMonth("2026-09");

    const resA = await generateInvoices(a.db, {
      tenant_id: a.tenantId, mode: "manual", force: false, billing_month: "2026-09", now: a.now });
    assertEquals(resA.invoices_created, 1);
    assertEquals((await getInvoice(a.db, a.parentId, "2026-09"))!.gross, 30);

    const resB = await generateInvoices(b.db, {
      tenant_id: b.tenantId, mode: "manual", force: false, billing_month: "2026-09", now: b.now });
    assertEquals(resB.invoices_created, 1);
    assertEquals((await getInvoice(b.db, b.parentId, "2026-09"))!.gross, 50);
  } finally {
    await a.teardown(); await b.teardown();
  }
});

Deno.test("sealing one tenant's month does NOT seal it for another", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2026-10") });
  const b = await newScenario({ price: 40, billing: monthEnded("2026-10") });
  try {
    const sa = await a.addSession("2026-10-03"); await a.mark(sa, "present");
    await a.completeMonth("2026-10");
    const resA = await generateInvoices(a.db, {
      tenant_id: a.tenantId, mode: "manual", force: false, billing_month: "2026-10", now: a.now });
    assert(resA.sealed, "tenant A's completed month should seal");

    const sb = await b.addSession("2026-10-03"); await b.mark(sb, "present");
    await b.completeMonth("2026-10");
    const resB = await generateInvoices(b.db, {
      tenant_id: b.tenantId, mode: "manual", force: false, billing_month: "2026-10", now: b.now });

    assertEquals(resB.status !== "already_complete", true,
      `tenant B was blocked by tenant A's seal: ${resB.status}`);
    assertEquals(resB.invoices_created, 1);
  } finally {
    await a.teardown(); await b.teardown();
  }
});

Deno.test("one tenant's unmarked lesson does not block another's billing", async () => {
  const a = await newScenario({ price: 30, enrolledAt: "2025-12-01", billing: monthEnded("2026-01") });
  const b = await newScenario({ price: 40, billing: monthEnded("2026-01") });
  try {
    const sa = await a.addSession("2026-01-03"); await a.mark(sa, "present");

    const sb = await b.addSession("2026-01-10"); await b.mark(sb, "present");
    await b.completeMonth("2026-01");

    const resA = await generateInvoices(a.db, {
      tenant_id: a.tenantId, mode: "manual", force: false, billing_month: "2026-01", now: a.now });
    assertEquals(resA.status, "incomplete_attendance");

    const resB = await generateInvoices(b.db, {
      tenant_id: b.tenantId, mode: "manual", force: false, billing_month: "2026-01", now: b.now });
    assertEquals(resB.invoices_created, 1, "tenant B must bill despite tenant A being blocked");
  } finally {
    await a.teardown(); await b.teardown();
  }
});

Deno.test("credit earned in one tenant is NOT spendable in another", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2026-11") });
  const b = await newScenario({ price: 30, billing: monthEnded("2026-11") });
  try {
    const s1 = await a.addSession("2026-11-07"); await a.mark(s1, "present");
    await a.completeMonth("2026-11");
    await generateInvoices(a.db, {
      tenant_id: a.tenantId, mode: "manual", force: true, billing_month: "2026-11", now: a.now });
    await a.mark(s1, "absent");
    assertEquals(await a.tenantCreditBalance(), 30);

    await b.db.from("parent_tenants")
      .insert({ parent_id: a.parentId, tenant_id: b.tenantId }).throwOnError();
    const stu = await b.db.from("students")
      .insert({ full_name: "Cross Kid", assignment_status: "assigned", tenant_id: b.tenantId })
      .select("id").single();
    await b.db.from("parent_students")
      .insert({ parent_id: a.parentId, student_id: stu.data!.id }).throwOnError();
    await b.db.from("student_class_enrolments")
      .insert({ student_id: stu.data!.id, class_id: b.classId, is_active: true,
                enrolled_at: "2026-11-01" }).throwOnError();

    const s2 = await b.addSession("2026-11-07");
    await b.mark(s2, "present", stu.data!.id);
    await b.mark(s2, "cancelled_rain");
    await b.completeMonth("2026-11");

    const resB = await generateInvoices(b.db, {
      tenant_id: b.tenantId, mode: "manual", force: true, billing_month: "2026-11", now: b.now });
    assertEquals(resB.invoices_created, 1);

    const invB = await getInvoice(b.db, a.parentId, "2026-11", b.tenantId);
    assertEquals(invB!.gross, 30);
    assertEquals(invB!.credit_applied, 0, "tenant A's credit must not touch tenant B's invoice");
    assertEquals(invB!.net, 30);
    assertEquals(await a.tenantCreditBalance(), 30);
  } finally {
    await b.db.from("parent_tenants").delete().eq("parent_id", a.parentId);
    await b.teardown(); await a.teardown();
  }
});

Deno.test("a parent with children in TWO tenants gets TWO invoices that month", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2026-12") });
  const b = await newScenario({ price: 45, billing: monthEnded("2026-12") });
  try {
    const s1 = await a.addSession("2026-12-05"); await a.mark(s1, "present");
    await a.completeMonth("2026-12");

    await b.db.from("parent_tenants")
      .insert({ parent_id: a.parentId, tenant_id: b.tenantId }).throwOnError();
    const stu = await b.db.from("students")
      .insert({ full_name: "Sibling", assignment_status: "assigned", tenant_id: b.tenantId })
      .select("id").single();
    await b.db.from("parent_students")
      .insert({ parent_id: a.parentId, student_id: stu.data!.id }).throwOnError();
    await b.db.from("student_class_enrolments")
      .insert({ student_id: stu.data!.id, class_id: b.classId, is_active: true,
                enrolled_at: "2026-12-01" }).throwOnError();
    const s2 = await b.addSession("2026-12-06");
    await b.mark(s2, "present", stu.data!.id);
    await b.mark(s2, "cancelled_rain");
    await b.completeMonth("2026-12");

    await generateInvoices(a.db, {
      tenant_id: a.tenantId, mode: "manual", force: true, billing_month: "2026-12", now: a.now });
    await generateInvoices(b.db, {
      tenant_id: b.tenantId, mode: "manual", force: true, billing_month: "2026-12", now: b.now });

    const { data: invs } = await a.db
      .from("invoices")
      .select("tenant_id, gross_amount")
      .eq("parent_id", a.parentId)
      .eq("billing_month", "2026-12");

    assertEquals(invs!.length, 2, "one invoice per business, not one in total");
    const byTenant = Object.fromEntries(
      invs!.map((i) => [i.tenant_id, Number(i.gross_amount)])
    );
    assertEquals(byTenant[a.tenantId], 30);
    assertEquals(byTenant[b.tenantId], 45);
  } finally {
    await b.db.from("parent_tenants").delete().eq("parent_id", a.parentId);
    await b.teardown(); await a.teardown();
  }
});

Deno.test("credit note references are numbered PER TENANT, both from 0001", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2027-02") });
  const b = await newScenario({ price: 30, billing: monthEnded("2027-02") });
  try {
    for (const s of [a, b]) {
      const sess = await s.addSession("2027-02-06");
      await s.mark(sess, "present");
      await s.completeMonth("2027-02");
      await generateInvoices(s.db, {
        tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2027-02", now: s.now });
      await s.mark(sess, "absent");
    }

    const refFor = async (s: typeof a) => {
      const { data } = await s.db
        .from("credit_notes")
        .select("reference_number")
        .eq("tenant_id", s.tenantId)
        .single();
      return data!.reference_number as string;
    };

    const refA = await refFor(a);
    const refB = await refFor(b);

    assert(refA.endsWith("-0001"), `tenant A got ${refA}`);
    assert(refB.endsWith("-0001"), `tenant B got ${refB}`);
  } finally {
    await a.teardown(); await b.teardown();
  }
});

Deno.test("all schools in one run: the totals add up every school's invoices", async () => {
  const a = await newScenario({ price: 30, billing: monthEnded("2026-06") });
  const made = [a];
  try {
    const b = await newScenario({ price: 45, billing: monthEnded("2026-06") });
    made.push(b);
    for (const s of made) {
      await s.mark(await s.addSession("2026-06-06"), "present");
      await s.completeMonth("2026-06");
    }
    const db = svcSeeingOnly([a.tenantId, b.tenantId]);
    const res = await generateInvoices(db, { mode: "manual", billing_month: "2026-06", now: a.now });
    const countFor = (id: string) => (res.per_tenant ?? []).find((r) => r.tenant_id === id)?.invoices_created;
    assertEquals([countFor(a.tenantId), countFor(b.tenantId)], [1, 1]);
    assertEquals(res.invoices_created, 2);
    assertEquals((res.created ?? []).map((c) => c.tenant_id).sort(), [a.tenantId, b.tenantId].sort());
    assertEquals(res.per_tenant?.length, 2, "no other school in the shared database was billed");
  } finally {
    await Promise.allSettled(made.map((s) => s.teardown())).then((ends) => {
      for (const end of ends) if (end.status === "rejected") throw end.reason;
    });
  }
});
