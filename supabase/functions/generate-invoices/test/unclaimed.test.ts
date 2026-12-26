
import { assertEquals, assert } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import { newScenario, monthEnded, getInvoice, unreadable } from "./helpers.ts";

Deno.test("TRIPWIRE: no unclaimed students → billing and sealing unchanged", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-10") });
  try {
    for (const d of ["2026-10-03", "2026-10-10"]) {
      const sess = await s.addSession(d);
      await s.mark(sess, "present");
    }
    await s.completeMonth("2026-10");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2026-10",
      now: s.now,
    });

    assertEquals(res.invoices_created, 1, "one invoice for the one parent");
    assertEquals(res.sealed, true, "a clean month still seals");
    assertEquals(res.unclaimed_billable, 0);

    const inv = await getInvoice(s.db, s.parentId, "2026-10");
    assertEquals(inv!.gross, 60, "2 lessons x $30");
    assertEquals(inv!.net, 60);

    const { data: items } = await s.db
      .from("invoice_items").select("id").eq("invoice_id", inv!.id);
    assertEquals(items!.length, 2, "one item per billable lesson");
  } finally {
    await s.teardown();
  }
});


Deno.test("unclaimed billable attendance holds the month OPEN", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-11") });
  try {
    const d = "2026-11-07";
    const sess = await s.addSession(d);
    await s.mark(sess, "present");

    const walkIn = await s.addUnclaimedStudent({
      name: "Walk In", enrolment: "trial", on: d,
    });
    await s.mark(sess, "trial_paid", walkIn);
    await s.completeMonth("2026-11");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2026-11", now: s.now,
    });

    assertEquals(res.sealed, false,
      "the month must NOT seal while a billable lesson has no parent to bill");
    assertEquals(res.unclaimed_billable, 1,
      "the run must REPORT the unclaimed lesson, not swallow it");

    assertEquals(res.invoices_created, 1);
    const inv = await getInvoice(s.db, s.parentId, "2026-11");
    assertEquals(inv!.gross, 30, "the walk-in is on nobody's invoice");
  } finally {
    await s.teardown();
  }
});

Deno.test("a FREE trial by an unclaimed student does not block — nothing is billable", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2026-12") });
  try {
    const d = "2026-12-05";
    const sess = await s.addSession(d);
    await s.mark(sess, "present");

    const walkIn = await s.addUnclaimedStudent({
      name: "Free Trial", enrolment: "trial", on: d,
    });
    await s.mark(sess, "trial_free", walkIn);
    await s.completeMonth("2026-12");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2026-12", now: s.now,
    });

    assertEquals(res.unclaimed_billable, 0, "trial_free is not billable");
    assertEquals(res.sealed, true, "so the month is genuinely finished");
  } finally {
    await s.teardown();
  }
});


Deno.test("a settlement covering the lesson date unblocks the month", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-01") });
  try {
    const d = "2027-01-02";
    const sess = await s.addSession(d);
    await s.mark(sess, "present");

    const walkIn = await s.addUnclaimedStudent({ enrolment: "trial", on: d });
    await s.mark(sess, "trial_paid", walkIn);
    await s.settle(walkIn, { through: d, kind: "paid_outside", amount: 30 });
    await s.completeMonth("2027-01");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-01", now: s.now,
    });

    assertEquals(res.unclaimed_billable, 0, "settled attendance no longer counts");
    assertEquals(res.sealed, true);
  } finally {
    await s.teardown();
  }
});

Deno.test("a write-off unblocks the month too — it just claims no money", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-02") });
  try {
    const d = "2027-02-06";
    const sess = await s.addSession(d);
    await s.mark(sess, "present");

    const walkIn = await s.addUnclaimedStudent({ enrolment: "trial", on: d });
    await s.mark(sess, "trial_paid", walkIn);
    await s.settle(walkIn, { through: d, kind: "written_off" });
    await s.completeMonth("2027-02");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-02", now: s.now,
    });

    assertEquals(res.unclaimed_billable, 0);
    assertEquals(res.sealed, true);
  } finally {
    await s.teardown();
  }
});

Deno.test("a settlement dated BEFORE the lesson does not cover it", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-03") });
  try {
    const early = "2027-03-06";
    const later = "2027-03-13";

    const sessEarly = await s.addSession(early);
    await s.mark(sessEarly, "present");
    const sessLater = await s.addSession(later);
    await s.mark(sessLater, "present");

    const walkIn = await s.addUnclaimedStudent({ enrolment: "trial", on: later });
    await s.mark(sessLater, "trial_paid", walkIn);
    await s.settle(walkIn, { through: early, kind: "paid_outside", amount: 30 });
    await s.completeMonth("2027-03");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-03", now: s.now,
    });

    assertEquals(res.unclaimed_billable, 1,
      "a lesson AFTER settled_through is still unsettled");
    assertEquals(res.sealed, false);
  } finally {
    await s.teardown();
  }
});

Deno.test("a REVERSED settlement stops covering — the block returns", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-04") });
  try {
    const d = "2027-04-03";
    const sess = await s.addSession(d);
    await s.mark(sess, "present");

    const walkIn = await s.addUnclaimedStudent({ enrolment: "trial", on: d });
    await s.mark(sess, "trial_paid", walkIn);
    await s.settle(walkIn, { through: d, kind: "written_off", reversed: true });
    await s.completeMonth("2027-04");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-04", now: s.now,
    });

    assertEquals(res.unclaimed_billable, 1, "a reversed settlement covers nothing");
    assertEquals(res.sealed, false);
  } finally {
    await s.teardown();
  }
});

Deno.test("an ongoing unclaimed student blocks for every lesson attended", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-05") });
  try {
    const slow = await s.addUnclaimedStudent({
      name: "Slow Parent Kid", enrolment: "ongoing",
    });

    for (const d of ["2027-05-01", "2027-05-08"]) {
      const sess = await s.addSession(d);
      await s.mark(sess, "present");
      await s.mark(sess, "present", slow);
    }
    await s.completeMonth("2027-05");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-05", now: s.now,
    });

    assertEquals(res.unclaimed_billable, 2, "both lessons are unbillable");
    assertEquals(res.sealed, false);
    assert(
      (res.unclaimed_students ?? []).some((u) => u.student_id === slow),
      "the run must name the student so the admin can act on it"
    );
  } finally {
    await s.teardown();
  }
});

for (const kind of ["paid_outside", "written_off"] as const) {
  Deno.test(`a parent who joins after a lesson was settled (${kind}) is billed only for the lessons after it`, async () => {
    const s = await newScenario({ price: 30, billing: monthEnded("2027-06") });
    try {
      const child = await s.addUnclaimedStudent({ name: "Joined Late", enrolment: "ongoing" });
      for (const d of ["2027-06-05", "2027-06-12", "2027-06-19"]) {
        const sess = await s.addSession(d);
        await s.mark(sess, "present");
        await s.mark(sess, "present", child);
      }
      await s.settle(child, { through: "2027-06-12", kind, amount: 60 });
      await s.db.from("parent_students").insert({ parent_id: s.parentId, student_id: child }).throwOnError();
      await s.completeMonth("2027-06");

      const res = await generateInvoices(s.db, {
        tenant_id: s.tenantId, mode: "manual", billing_month: "2027-06", now: s.now,
      });

      assertEquals(res.unclaimed_billable, 0);
      assertEquals(res.sealed, true);
      const inv = await getInvoice(s.db, s.parentId, "2027-06");
      const { data: items } = await s.db.from("invoice_items")
        .select("student_id, session_date").eq("invoice_id", inv!.id).order("session_date");
      assertEquals(items!.filter((i) => i.student_id === child).map((i) => i.session_date), ["2027-06-19"]);
      assertEquals(items!.filter((i) => i.student_id !== child).length, 3, "a sibling's lessons are untouched");
      assertEquals(inv!.gross, 120);
    } finally {
      await s.teardown();
    }
  });
}

Deno.test("a reversed settlement bills the parent who joined for every lesson", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-07") });
  try {
    const child = await s.addUnclaimedStudent({ name: "Joined Late", enrolment: "ongoing" });
    const sess = await s.addSession("2027-07-03");
    await s.mark(sess, "present");
    await s.mark(sess, "present", child);
    await s.settle(child, { through: "2027-07-03", reversed: true });
    await s.db.from("parent_students").insert({ parent_id: s.parentId, student_id: child }).throwOnError();
    await s.completeMonth("2027-07");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-07", now: s.now,
    });

    assertEquals((await getInvoice(s.db, s.parentId, "2027-07"))!.gross, 60);
  } finally {
    await s.teardown();
  }
});

Deno.test("a month whose only lessons were settled seals without an invoice", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-08") });
  try {
    const sess = await s.addSession("2027-08-07");
    await s.mark(sess, "present");
    await s.settle(s.studentId, { through: "2027-08-07" });
    await s.completeMonth("2027-08");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-08", now: s.now,
    });

    assertEquals(res.invoices_created, 0);
    assertEquals(res.sealed, true);
    assertEquals(await getInvoice(s.db, s.parentId, "2027-08"), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("settlements that cannot be read stop the run before anything is invoiced", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-09") });
  try {
    const sess = await s.addSession("2027-09-04");
    await s.mark(sess, "present");
    await s.completeMonth("2027-09");

    const stopped = await generateInvoices(unreadable(s.db, "student_settlements"), {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-09", now: s.now,
    });
    assertEquals(stopped.status, "tenant_unreadable");
    assert(stopped.message?.includes("Try again"));
    assertEquals(stopped.sealed, false);
    assertEquals(await getInvoice(s.db, s.parentId, "2027-09"), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("a blocked run counts lessons with no parent, but names nobody to settle until every class is marked", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-10") });
  try {
    const child = await s.addUnclaimedStudent({ name: "No Parent", enrolment: "ongoing" });
    const { data: later } = await s.db.from("classes").insert({
      coach_id: s.coachId, title: `Half marked ${s.tag}`, day_of_week: "sunday", start_time: "09:00", end_time: "10:00",
      location_id: s.locationId, price_per_lesson: 30, category_id: s.categoryId,
    }).select("id").single().throwOnError();
    await s.db.from("student_class_enrolments").insert({
      student_id: child, class_id: later!.id, is_active: true, enrolled_at: "2027-10-01",
    }).throwOnError();
    const { data: half } = await s.db.from("lesson_sessions").insert({
      class_id: later!.id, session_date: "2027-10-03", status: "scheduled",
    }).select("id").single().throwOnError();
    await s.mark(half!.id, "present", child);
    const sess = await s.addSession("2027-10-16");
    await s.mark(sess, "present");
    await s.mark(sess, "present", child);
    for (const rained of ["2027-10-02", "2027-10-09", "2027-10-23", "2027-10-30"]) {
      const off = await s.addSession(rained);
      await s.mark(off, "cancelled_rain");
      await s.mark(off, "cancelled_rain", child);
    }

    const blocked = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-10", now: s.now,
    });
    assertEquals([blocked.status, blocked.unclaimed_billable, blocked.unclaimed_students], ["incomplete_attendance", 1, undefined]);

    for (const rained of ["2027-10-10", "2027-10-17", "2027-10-24", "2027-10-31"]) {
      const { data: off } = await s.db.from("lesson_sessions").insert({
        class_id: later!.id, session_date: rained, status: "scheduled",
      }).select("id").single().throwOnError();
      await s.mark(off!.id, "cancelled_rain", child);
    }
    const complete = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-10", now: s.now,
    });
    assertEquals(
      (complete.unclaimed_students ?? []).map((u) => [u.student_id, u.lessons, u.earliest_session_date, u.latest_session_date]),
      [[child, 2, "2027-10-03", "2027-10-16"]],
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("a settlement made at a child's earlier school never removes a lesson from this school's invoice", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-11") });
  const other = await newScenario({ price: 30 });
  let settlement: string | null = null;
  try {
    const sess = await s.addSession("2027-11-06");
    await s.mark(sess, "present");
    await s.db.from("students").update({ tenant_id: other.tenantId }).eq("id", s.studentId).throwOnError();
    settlement = await other.settle(s.studentId, { through: "2027-11-30" });
    await s.db.from("students").update({ tenant_id: s.tenantId }).eq("id", s.studentId).throwOnError();
    await s.completeMonth("2027-11");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-11", now: s.now,
    });

    assertEquals((await getInvoice(s.db, s.parentId, "2027-11", s.tenantId))?.gross, 30);
  } finally {
    if (settlement) await s.db.from("student_settlements").delete().eq("id", settlement);
    await other.teardown();
    await s.teardown();
  }
});
