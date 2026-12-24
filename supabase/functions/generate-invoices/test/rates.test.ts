
import {
  assert,
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { readClassRates } from "../dao/billing.repo.ts";
import { emailCreatedInvoices, retryUnsentInvoiceEmails } from "../domain/emailDelivery.ts";
import {
  newScenario,
  monthEnded,
  getInvoice,
  checkInvariants,
  svc,
} from "./helpers.ts";



Deno.test("rates: repricing a class does NOT change an earlier unbilled month", async () => {
  const s = await newScenario({ price: 35, billing: monthEnded("2026-05") });
  try {
    const m1 = await s.addSession("2026-05-02"); await s.mark(m1, "present");
    const m2 = await s.addSession("2026-05-09"); await s.mark(m2, "present");
    await s.completeMonth("2026-05");

    await s.setRate({ from: "2026-06-01", price: 45 });

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-05", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-05", s.tenantId);
    assertEquals(inv!.gross, 70);
  } finally {
    await s.teardown();
  }
});

Deno.test("rates: a mid-month change splits the invoice at the effective date", async () => {
  const s = await newScenario({ price: 35, billing: monthEnded("2026-07") });
  try {
    const early = await s.addSession("2026-07-04"); await s.mark(early, "present");
    const late  = await s.addSession("2026-07-18"); await s.mark(late,  "present");
    await s.completeMonth("2026-07");

    await s.setRate({ from: "2026-07-15", price: 45 });

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-07", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-07", s.tenantId);
    assertEquals(inv!.gross, 80);
  } finally {
    await s.teardown();
  }
});

Deno.test("rates: a class with no rate in force refuses to bill, loudly", async () => {
  const s = await newScenario({ price: 35, billing: monthEnded("2026-07") });
  try {
    const j1 = await s.addSession("2026-07-04"); await s.mark(j1, "present");
    await s.completeMonth("2026-07");

    await s.db.from("class_rates").delete().eq("class_id", s.classId);

    await assertRejects(
      () => generateInvoices(s.db, {
        tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-07", now: s.now }),
      Error,
      "No class rate in force",
    );

    const inv = await getInvoice(s.db, s.parentId, "2026-07", s.tenantId);
    assertEquals(inv, null);
  } finally {
    await s.teardown();
  }
});

Deno.test("invoice_items snapshots the student name, and a rename cannot rewrite it", async () => {
  const s = await newScenario({ price: 25, billing: monthEnded("2026-07") });
  try {
    const a = await s.addSession("2026-07-04");
    await s.mark(a, "present");
    await s.completeMonth("2026-07");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: "2026-07", now: s.now });

    const inv = await getInvoice(s.db, s.parentId, "2026-07", s.tenantId);
    const { data: before } = await s.db
      .from("invoice_items")
      .select("student_name")
      .eq("invoice_id", inv!.id);

    assertEquals(before!.length, 1);
    assert(
      before![0].student_name && before![0].student_name.startsWith("Kid "),
      `expected a snapshotted name, got ${JSON.stringify(before![0].student_name)}`,
    );
    const invoicedAs = before![0].student_name;

    await s.db
      .from("students")
      .update({ full_name: "Renamed Entirely" })
      .eq("id", s.studentId).throwOnError();

    const { data: after } = await s.db
      .from("invoice_items")
      .select("student_name")
      .eq("invoice_id", inv!.id);

    assertEquals(after![0].student_name, invoicedAs);
    assert(
      after![0].student_name !== "Renamed Entirely",
      "the rename reached back into an already-issued invoice",
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("class prices: every price change is read, past the 1,000 rows one answer can hold", async () => {
  const s = await newScenario({ price: 30 });
  try {
    const day = (n: number) => new Date(Date.UTC(2010, 0, 1 + n)).toISOString().slice(0, 10);
    const rows = Array.from({ length: 1100 }, (_, n) => ({
      class_id: s.classId, price_per_lesson: 31, paid_coach_id: s.coachId, effective_from: day(n),
    }));
    await s.db.from("class_rates").insert(rows).throwOnError();
    const { count } = await s.db.from("class_rates").select("id", { count: "exact", head: true }).eq("class_id", s.classId);
    const read = await readClassRates(s.db, [{ id: s.classId }]);
    assertEquals([read.length, new Set(read.map((r) => r.effective_from)).size], [count, count]);
    assert(count! > 1000);
  } finally {
    await s.teardown();
  }
});
