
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



Deno.test("multi-class parent: one invoice covering BOTH classes' lessons", async () => {
  const s = await newScenario({
    price: 30, secondClass: { price: 20 }, billing: monthEnded("2026-09"),
  });
  try {
    const a = await s.addSession("2026-09-05");
    await s.mark(a, "present");
    const b = await s.addSession("2026-09-12", s.classId2);
    await s.mark(b, "present", s.studentId2);
    await s.completeMonth("2026-09");
    await s.completeMonth("2026-09", s.classId2);

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-09",
      now: s.now,
    });

    assertEquals(res.invoices_created, 1);
    const inv = await getInvoice(s.db, s.parentId, "2026-09");
    assertEquals(inv!.gross, 50);
    assertEquals(inv!.net, 50);

    const { data: items } = await s.db
      .from("invoice_items")
      .select("class_title, amount")
      .eq("invoice_id", inv!.id);
    assertEquals(items!.length, 2);
    assertEquals(new Set(items!.map((i) => i.class_title)).size, 2);

    assertEquals(res.created!.length, 1);
    assertEquals(res.created![0].items.length, 2);

    const chk = await checkInvariants(s.db, s.parentId);
    assert(chk.ok, chk.problems.join("; "));
  } finally {
    await s.teardown();
  }
});

Deno.test("multi-class parent: auto run defers the parent while any of their classes is unmarked", async () => {
  const s = await newScenario({
    price: 30, secondClass: { price: 20 }, billing: monthEnded("2026-10"),
  });
  try {
    const a = await s.addSession("2026-10-03");
    await s.mark(a, "present");
    const b = await s.addSession("2026-10-10", s.classId2);
    await s.completeMonth("2026-10");
    await s.completeMonth("2026-10", s.classId2);

    const run1 = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2026-10",
      now: s.now,
    });
    assertEquals(run1.invoices_created, 0);
    assertEquals(run1.parents_deferred, 1);
    assert(run1.classes_still_incomplete! >= 1);
    assertEquals(await getInvoice(s.db, s.parentId, "2026-10"), null);

    const { data: sealedEarly } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("billing_month", "2026-10")
      .maybeSingle();
    assertEquals(sealedEarly, null);

    await s.mark(b, "present", s.studentId2);
    const run2 = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2026-10",
      now: s.now,
    });
    assertEquals(run2.invoices_created, 1);
    assertEquals(run2.parents_deferred, 0);
    assertEquals(run2.classes_still_incomplete, 0);

    const inv = await getInvoice(s.db, s.parentId, "2026-10");
    assertEquals(inv!.gross, 50);

    const { data: sealed } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("billing_month", "2026-10")
      .maybeSingle();
    assert(sealed, "fully-marked auto run should seal the month");
  } finally {
    await s.db.from("billing_periods").delete().eq("billing_month", "2026-10");
    await s.teardown();
  }
});

Deno.test("multi-class parent: credit draws against the COMBINED gross", async () => {
  const s = await newScenario({
    price: 30, secondClass: { price: 20 }, billing: monthEnded("2026-12"),
  });
  try {
    const m1 = await s.addSession("2026-11-07");
    await s.mark(m1, "present");
    await s.completeMonth("2026-11");
    await s.completeMonth("2026-11", s.classId2);
    await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-11",
      now: s.now,
    });
    await s.mark(m1, "absent");
    assertEquals(await s.creditBalance(), 30);

    const c1 = await s.addSession("2026-12-05");
    await s.mark(c1, "present");
    const c2 = await s.addSession("2026-12-12", s.classId2);
    await s.mark(c2, "present", s.studentId2);
    await s.completeMonth("2026-12");
    await s.completeMonth("2026-12", s.classId2);
    await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2026-12",
      now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2026-12");
    assertEquals(inv!.gross, 50);
    assertEquals(inv!.credit_applied, 30);
    assertEquals(inv!.net, 20);
    assertEquals(inv!.status, "outstanding");
    assertEquals(await s.creditBalance(), 0);

    const chk = await checkInvariants(s.db, s.parentId);
    assert(chk.ok, chk.problems.join("; "));
  } finally {
    await s.teardown();
  }
});

Deno.test("multi-class parent: force does NOT bypass the block; marking clears it", async () => {
  const s = await newScenario({
    price: 30, secondClass: { price: 20 }, billing: monthEnded("2027-01"),
  });
  try {
    const a = await s.addSession("2027-01-09");
    await s.mark(a, "present");
    const b = await s.addSession("2027-01-16", s.classId2);
    await s.completeMonth("2027-01");
    await s.completeMonth("2027-01", s.classId2);

    const blocked = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2027-01",
      now: s.now,
    });
    assertEquals(blocked.status, "incomplete_attendance");
    assertEquals(blocked.invoices_created, 0);
    assertEquals(await getInvoice(s.db, s.parentId, "2027-01"), null);
    assertEquals(blocked.blocking![0].session_date, "2027-01-16");

    await s.mark(b, "present", s.studentId2);
    const ok = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2027-01",
      now: s.now,
    });
    assertEquals(ok.invoices_created, 1);
    assertEquals(ok.parents_deferred, 0);

    const inv = await getInvoice(s.db, s.parentId, "2027-01");
    assertEquals(inv!.gross, 50);
    assertEquals(inv!.status, "outstanding");
  } finally {
    await s.teardown();
  }
});

Deno.test("deferral is reported even when NO class was tallied", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-02") });
  try {
    await s.addSession("2027-02-06");
    await s.completeMonth("2027-02");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2027-02",
      now: s.now,
    });

    assertEquals(res.status, "incomplete_attendance");
    assertEquals(res.invoices_created, 0);
    assertEquals(res.parents_deferred, 1);
    assertEquals(res.blocking!.length, 1);
    assertEquals(res.blocking![0].unmarked_student_count, 1);
  } finally {
    await s.teardown();
  }
});
