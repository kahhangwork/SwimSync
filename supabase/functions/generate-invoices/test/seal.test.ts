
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
  withBadLineItem,
  withMarkSavedMidRun,
  withPriceSavedMidRun,
  svc,
} from "./helpers.ts";



Deno.test("seal: a MANUAL run that finishes the month seals it; cron then no-ops", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-07") });
  try {
    const a = await s.addSession("2021-07-03"); await s.mark(a, "present");
    await s.completeMonth("2021-07");

    const manual = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2021-07",
      now: s.now,
    });
    assertEquals(manual.invoices_created, 1);
    assertEquals(manual.sealed, true);
    assertEquals(manual.classes_still_incomplete, 0);

    const { data: period } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("tenant_id", s.tenantId)
      .eq("billing_month", "2021-07")
      .maybeSingle();
    assert(period, "a completed manual run should seal the month");

    const cron = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "auto",
      billing_month: "2021-07",
      now: new Date("2021-08-07T02:00:00Z"),
    });
    assertEquals(cron.status, "already_complete");
    assertEquals(cron.invoices_created, undefined);
  } finally {
    await s.teardown();
  }
});

Deno.test("seal: a forced run on an INCOMPLETE month bills nothing and seals nothing", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-08") });
  try {
    const a = await s.addSession("2021-08-07"); await s.mark(a, "present");
    await s.addSession("2021-08-14");
    await s.completeMonth("2021-08");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2021-08",
      now: s.now,
    });

    assertEquals(res.status, "incomplete_attendance");
    assertEquals(res.invoices_created, 0);
    assertEquals(res.sealed, false);
    assert(
      res.classes_still_incomplete! >= 1,
      "forced runs must still MEASURE incompleteness, or sealing is unsafe"
    );

    const { data: period } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("tenant_id", s.tenantId)
      .eq("billing_month", "2021-08")
      .maybeSingle();
    assertEquals(period, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("seal: a month nobody marked is BLOCKED, and never sealed", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-11") });
  try {
    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2021-11",
      now: s.now,
    });

    assertEquals(res.invoices_created, 0);
    assertEquals(res.sealed, false);
    assertEquals(res.status, "incomplete_attendance");
    assertEquals((res.blocking ?? []).length, 4);

    const { data: period } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("billing_month", "2021-11")
      .eq("tenant_id", s.tenantId)
      .maybeSingle();
    assertEquals(period, null, "an unmarked month must not be sealed");

    const a = await s.addSession("2021-11-06");
    await s.mark(a, "present");
    await s.completeMonth("2021-11");
    const after = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2021-11",
      now: s.now,
    });
    assertEquals(after.invoices_created, 1);
    assertEquals(after.sealed, true);
  } finally {
    await s.teardown();
  }
});

Deno.test("seal: a month with genuinely NOTHING DUE reports nothing_to_bill and stays open", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-03") });
  try {
    await s.db
      .from("student_class_enrolments")
      .update({ is_active: false, unenrolled_at: "2021-03-01T12:00:00+08:00" })
      .eq("student_id", s.studentId).throwOnError();

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2021-03",
      now: s.now,
    });

    assertEquals(res.invoices_created, 0);
    assertEquals(res.sealed, false);
    assertEquals(res.status, "nothing_to_bill");
    assertStringIncludes(res.message ?? "", "left OPEN");

    const { data: period } = await s.db
      .from("billing_periods")
      .select("billing_month")
      .eq("billing_month", "2021-03")
      .eq("tenant_id", s.tenantId)
      .maybeSingle();
    assertEquals(period, null, "a month that reckoned with nothing must not seal");
  } finally {
    await s.teardown();
  }
});

Deno.test("seal: a fully-marked month with NO billable lesson still seals", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-12") });
  try {
    const a = await s.addSession("2021-12-04");
    await s.mark(a, "cancelled_rain");
    await s.completeMonth("2021-12");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2021-12",
      now: s.now,
    });

    assertEquals(res.invoices_created, 0);
    assertEquals(res.sealed, true, "a complete month with no billable lesson is still finished");
  } finally {
    await s.teardown();
  }
});

Deno.test("seal: sealing twice is a no-op, not a duplicate-key error", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-09") });
  try {
    const a = await s.addSession("2021-09-04"); await s.mark(a, "present");
    await s.completeMonth("2021-09");

    const first = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2021-09",
      now: s.now,
    });
    assertEquals(first.sealed, true);
    assertEquals(first.invoices_created, 1);

    const second = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      force: true,
      billing_month: "2021-09",
      now: s.now,
    });
    assertEquals(second.sealed, true);
    assertEquals(second.invoices_created, 0);

    const { count } = await s.db
      .from("billing_periods")
      .select("billing_month", { count: "exact", head: true })
      .eq("tenant_id", s.tenantId)
      .eq("billing_month", "2021-09");
    assertEquals(count, 1);
  } finally {
    await s.teardown();
  }
});

Deno.test("seal: a failed invoice write leaves NOTHING behind, and the next run bills in full and seals", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-09") });
  try {
    const a = await s.addSession("2021-09-04"); await s.mark(a, "present");
    await s.completeMonth("2021-09");
    const opts = { tenant_id: s.tenantId, mode: "manual" as const, billing_month: "2021-09", now: s.now };

    const failed = await generateInvoices(withBadLineItem(s.db), opts);
    assertStringIncludes(JSON.stringify(failed.results), "create_invoice_with_items failed");
    assertStringIncludes(JSON.stringify(failed.results), "class_title");
    assertEquals(failed.invoices_created, 0);
    assertEquals((failed.created ?? []).length, 0, "nothing is handed to the email step");
    assertEquals(failed.sealed, false, "sealing would lock out the retry");
    assertEquals(failed.status, "invoice_write_failed", "a failed save is not unmarked attendance");
    assertEquals(
      failed.message,
      "1 family was not billed: the invoice could not be saved. Press Generate again."
    );
    const auto = await generateInvoices(withBadLineItem(s.db), {
      ...opts, mode: "auto", now: new Date("2021-10-08T02:00:00Z"),
    });
    assertEquals(auto.status, "invoice_write_failed", "an automatic run names the same cause");
    assertEquals(await getInvoice(s.db, s.parentId, "2021-09"), null, "no half-written invoice");

    const retried = await generateInvoices(s.db, opts);
    assertEquals(retried.invoices_created, 1);
    assertEquals(retried.sealed, true);
    const inv = await getInvoice(s.db, s.parentId, "2021-09");
    assertEquals(inv!.gross, 30);
    const { count } = await s.db
      .from("invoice_items").select("id", { count: "exact", head: true }).eq("invoice_id", inv!.id);
    assertEquals(count, 1, "the sealed invoice carries its line item");
  } finally {
    await s.teardown();
  }
});

Deno.test("price saved mid-run: the family is not billed at the old price, and the next run uses the new one", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2021-09") });
  try {
    const a = await s.addSession("2021-09-04"); await s.mark(a, "present");
    await s.completeMonth("2021-09");
    const opts = { tenant_id: s.tenantId, mode: "manual" as const, billing_month: "2021-09", now: s.now };

    const raced = await generateInvoices(withPriceSavedMidRun(s.db, s.classId, 45), opts);
    assertEquals(raced.invoices_created, 0);
    assertEquals(raced.sealed, false);
    assertEquals(raced.status, "invoice_write_failed");
    assertEquals(
      raced.message,
      "A class price changed while the invoices were being made, so 1 family was not billed. Press Generate again."
    );
    assertEquals(await getInvoice(s.db, s.parentId, "2021-09"), null);

    const retried = await generateInvoices(s.db, opts);
    assertEquals(retried.sealed, true);
    assertEquals((await getInvoice(s.db, s.parentId, "2021-09"))!.gross, 45);
  } finally {
    await s.teardown();
  }
});

for (const [status, lines] of [["absent", ["2021-09-11:present"]], ["trial_paid", ["2021-09-04:trial_paid", "2021-09-11:present"]]] as const) {
  Deno.test(`mark saved mid-run (${status}): the family is not billed for the old mark, and the next run uses the new one`, async () => {
    const s = await newScenario({ price: 30, billing: monthEnded("2021-09") });
    try {
      const a = await s.addSession("2021-09-04"); await s.mark(a, "present");
      const b = await s.addSession("2021-09-11"); await s.mark(b, "present");
      await s.completeMonth("2021-09");
      const opts = { tenant_id: s.tenantId, mode: "manual" as const, billing_month: "2021-09", now: s.now };

      const raced = await generateInvoices(withMarkSavedMidRun(s.db, a, status), opts);
      assertEquals(raced.invoices_created, 0);
      assertEquals(raced.sealed, false);
      assertEquals(raced.status, "invoice_write_failed");
      assertEquals(
        raced.message,
        "An attendance mark changed while the invoices were being made, so 1 family was not billed. Press Generate again."
      );
      assertEquals(await getInvoice(s.db, s.parentId, "2021-09"), null);

      const retried = await generateInvoices(s.db, opts);
      assertEquals(retried.sealed, true);
      const inv = await getInvoice(s.db, s.parentId, "2021-09");
      assertEquals(inv!.gross, 30 * lines.length);
      const { data } = await s.db
        .from("invoice_items").select("session_date, attendance_status").eq("invoice_id", inv!.id).order("session_date").throwOnError();
      assertEquals(data!.map((i) => `${i.session_date}:${i.attendance_status}`), [...lines]);
    } finally {
      await s.teardown();
    }
  });
}

Deno.test("a refused seal keeps the month open and preserves the issued count", async () => {
  const { sealAndReport } = await import("../domain/seal.ts");
  for (const rejected of [false, null, "error"]) {
    const db = {
      rpc(name: string) {
        return name === "lesson_billing_enabled"
          ? { data: true, error: null }
          : { data: rejected, error: rejected === "error" ? { message: "busy" } : null };
      },
      from: () => ({ upsert: () => ({ error: { message: "busy" } }) }),
    } as unknown as Parameters<typeof sealAndReport>[0];
    const result = await sealAndReport(db, {
      tenantId: "school", billingMonth: "2026-09", mode: "manual", force: true,
      classesComplete: 1, classesIncomplete: 0, deferredParents: new Set(),
      unclaimedBillable: 0, unclaimedStudents: [], invoicesCreated: 1,
      invoiceWritesFailed: 0, pricesChanged: 0, marksChanged: 0,
      created: [], log: [], tStart: 0, tGuards: 0, tTally: 0,
    });
    assertEquals(result.invoices_created, 1);
    assertEquals(result.sealed, false);
    assertEquals(result.status, "invoice_write_failed");
    assertStringIncludes(result.message ?? "", "Generate again");
  }
});
