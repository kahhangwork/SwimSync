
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


Deno.test("completeness gate: an unmarked lesson blocks BOTH auto and manual", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-04") });
  try {
    const a = await s.addSession("2026-04-04"); await s.mark(a, "present");
    const b = await s.addSession("2026-04-11");
    await s.completeMonth("2026-04");

    const auto = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "auto", billing_month: "2026-04", now: s.now });
    assertEquals(auto.status, "incomplete_attendance");
    assertEquals(auto.invoices_created, 0);

    const man = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-04", now: s.now });
    assertEquals(man.status, "incomplete_attendance");
    assertEquals(man.invoices_created, 0);
    assertEquals(man.blocking!.length, 1);
    assertEquals(man.blocking![0].session_date, "2026-04-11");
    assertEquals(man.blocking![0].unmarked_student_count, 1);
    assertEquals(await getInvoice(s.db, s.parentId, "2026-04"), null);

    await s.mark(b, "cancelled_rain");
    const ok = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-04", now: s.now });
    assertEquals(ok.invoices_created, 1);
    const inv = await getInvoice(s.db, s.parentId, "2026-04");
    assertEquals(inv!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("unenrolling a child clears the block their unmarked lesson caused", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-11") });
  try {
    const a = await s.addSession("2027-11-06"); await s.mark(a, "present");
    const b = await s.addSession("2027-11-13");
    void b;

    const blocked = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2027-11",
      now: s.now,
    });
    assertEquals(blocked.status, "incomplete_attendance");

    await s.db
      .from("student_class_enrolments")
      .update({ is_active: false, unenrolled_at: "2027-11-10T12:00:00+08:00" })
      .eq("student_id", s.studentId).throwOnError();

    const ok = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2027-11",
      now: s.now,
    });
    assertEquals(ok.status, "complete — billing month sealed");
    assertEquals(ok.invoices_created, 1);
    assertEquals((await getInvoice(s.db, s.parentId, "2027-11"))!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("BLOCKS a lesson date that has no session row at all", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2025-12-01", billing: monthEnded("2026-01") });
  try {
    for (const d of ["2026-01-03", "2026-01-10", "2026-01-17", "2026-01-24"]) {
      const id = await s.addSession(d);
      await s.mark(id, "present");
    }

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: false,
      billing_month: "2026-01", now: s.now });

    assertEquals(res.status, "incomplete_attendance");
    assertEquals(res.invoices_created, 0);
    assert(
      (res.blocking ?? []).some((b) => b.session_date === "2026-01-31"),
      `expected 2026-01-31 to block; got ${JSON.stringify(res.blocking)}`
    );
    assertEquals(await getInvoice(s.db, s.parentId, "2026-01"), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("BLOCKS a class whose whole month is unmarked (no sessions at all)", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2025-12-01", billing: monthEnded("2026-01") });
  try {
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: false,
      billing_month: "2026-01", now: s.now });

    assertEquals(res.status, "incomplete_attendance");
    assertEquals(res.invoices_created, 0);
    assertEquals(
      (res.blocking ?? []).filter((b) => b.class_id === s.classId).length,
      5
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("marking the missing lesson cancelled clears the block and bills the rest", async () => {
  const s = await newScenario({ price: 30, enrolledAt: "2025-12-01", billing: monthEnded("2026-01") });
  try {
    for (const d of ["2026-01-03", "2026-01-10", "2026-01-17", "2026-01-24"]) {
      const id = await s.addSession(d);
      await s.mark(id, "present");
    }
    const blocked = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual", force: false, billing_month: "2026-01", now: s.now });
    assertEquals(blocked.status, "incomplete_attendance");

    const last = await s.addSession("2026-01-31");
    await s.mark(last, "cancelled_rain");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual", force: false, billing_month: "2026-01", now: s.now });
    assertEquals(res.invoices_created, 1);
    assertEquals((await getInvoice(s.db, s.parentId, "2026-01"))!.gross, 120);
    assert(res.sealed, "a genuinely complete month should seal");
  } finally {
    await s.teardown();
  }
});
