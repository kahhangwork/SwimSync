
import { assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import { newScenario, monthEnded, getInvoice } from "./helpers.ts";


Deno.test("a booked trial is expected on ITS date, and blocks while unmarked", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-06") });
  try {
    const sess = await s.addSession("2027-06-05");
    await s.mark(sess, "present");

    const kid = await s.addUnclaimedStudent({ name: "Trial Kid", enrolment: "none" });
    await s.bookTrial(kid, "2027-06-05");
    await s.completeMonth("2027-06");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-06", now: s.now,
    });

    assertEquals(res.sealed, false, "an unmarked booking holds the month open");
    assertEquals(
      res.status,
      "incomplete_attendance",
      "and it reports as unmarked attendance — because that is what it is"
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("a booked trial is NOT expected at the class's other lessons", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-07") });
  try {
    const sessions: Record<string, string> = {};
    for (const d of ["2027-07-03", "2027-07-10"]) {
      sessions[d] = await s.addSession(d);
      await s.mark(sessions[d], "present");
    }

    const kid = await s.addUnclaimedStudent({ name: "One Lesson Kid", enrolment: "none" });
    await s.bookTrial(kid, "2027-07-03");
    await s.mark(sessions["2027-07-03"], "trial_free", kid);
    await s.completeMonth("2027-07");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-07", now: s.now,
    });

    assertEquals(
      res.sealed,
      true,
      "the 10th does not expect them — a trial is one lesson, not a standing arrangement"
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("a CANCELLED booking expects nobody", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-08") });
  try {
    const sess = await s.addSession("2027-08-07");
    await s.mark(sess, "present");

    const kid = await s.addUnclaimedStudent({ name: "Cancelled Kid", enrolment: "none" });
    const booking = await s.bookTrial(kid, "2027-08-07");
    await s.db
      .from("trial_bookings")
      .update({ cancelled_at: new Date(0).toISOString(), cancelled_by: s.coachProfileId })
      .eq("id", booking).throwOnError();
    await s.completeMonth("2027-08");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-08", now: s.now,
    });

    assertEquals(res.sealed, true, "a cancelled booking does not hold the month open");
  } finally {
    await s.teardown();
  }
});


async function claim(s: Awaited<ReturnType<typeof newScenario>>, studentId: string) {
  await s.db.from("parent_students").insert({
    parent_id: s.parentId,
    student_id: studentId,
  }).throwOnError();
}

Deno.test("with NO trial rate set, a paid trial bills at the CLASS rate", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-09") });
  try {
    const kid = await s.addUnclaimedStudent({ name: "Unpriced Trial", enrolment: "none" });
    await claim(s, kid);
    await s.bookTrial(kid, "2027-09-04");

    const sess = await s.addSession("2027-09-04");
    await s.mark(sess, "present");
    await s.mark(sess, "trial_paid", kid);
    await s.completeMonth("2027-09");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-09", now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2027-09");
    assertEquals(inv!.gross, 60, "an unpriced category falls back to the class rate — never 0");
  } finally {
    await s.teardown();
  }
});

Deno.test("with a trial rate set, a paid trial bills at THAT rate", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-10") });
  try {
    await s.setTrialRate(s.categoryId, 12, "2027-01-01");

    const kid = await s.addUnclaimedStudent({ name: "Priced Trial", enrolment: "none" });
    await claim(s, kid);
    await s.bookTrial(kid, "2027-10-02");

    const sess = await s.addSession("2027-10-02");
    await s.mark(sess, "present");
    await s.mark(sess, "trial_paid", kid);
    await s.completeMonth("2027-10");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-10", now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2027-10");
    assertEquals(inv!.gross, 42, "30 for the enrolled lesson + 12 for the trial");
  } finally {
    await s.teardown();
  }
});

Deno.test("a rate effective AFTER the lesson does not apply to it", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-11") });
  try {
    await s.setTrialRate(s.categoryId, 12, "2027-01-01");
    await s.setTrialRate(s.categoryId, 99, "2027-12-01");

    const kid = await s.addUnclaimedStudent({ name: "Dated Trial", enrolment: "none" });
    await claim(s, kid);
    await s.bookTrial(kid, "2027-11-06");

    const sess = await s.addSession("2027-11-06");
    await s.mark(sess, "present");
    await s.mark(sess, "trial_paid", kid);
    await s.completeMonth("2027-11");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-11", now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2027-11");
    assertEquals(inv!.gross, 42, "the rate in force ON THE LESSON'S DATE — 12, not 99");
  } finally {
    await s.teardown();
  }
});

Deno.test("re-tagging the CLASS does not reprice a trial already booked", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2027-12") });
  try {
    await s.setTrialRate(s.categoryId, 12, "2027-01-01");
    await s.setTrialRate(s.categoryId2, 88, "2027-01-01");

    const kid = await s.addUnclaimedStudent({ name: "Snapshot Trial", enrolment: "none" });
    await claim(s, kid);
    await s.bookTrial(kid, "2027-12-04");

    await s.db
      .from("classes")
      .update({ category_id: s.categoryId2 })
      .eq("id", s.classId).throwOnError();

    const sess = await s.addSession("2027-12-04");
    await s.mark(sess, "present");
    await s.mark(sess, "trial_paid", kid);
    await s.completeMonth("2027-12");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2027-12", now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2027-12");
    assertEquals(
      inv!.gross,
      42,
      "priced from the BOOKING's category (12), not the class's current one (88)"
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("trial_free stays free even with a trial rate configured", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2028-01") });
  try {
    await s.setTrialRate(s.categoryId, 12, "2027-01-01");

    const kid = await s.addUnclaimedStudent({ name: "Free Trial", enrolment: "none" });
    await claim(s, kid);
    await s.bookTrial(kid, "2028-01-01");

    const sess = await s.addSession("2028-01-01");
    await s.mark(sess, "present");
    await s.mark(sess, "trial_free", kid);
    await s.completeMonth("2028-01");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2028-01", now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2028-01");
    assertEquals(inv!.gross, 30, "only the enrolled lesson — a free trial contributes 0");
  } finally {
    await s.teardown();
  }
});

Deno.test("a booked child marked PRESENT bills the class rate, not the trial rate", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded("2028-02") });
  try {
    await s.setTrialRate(s.categoryId, 12, "2027-01-01");

    const kid = await s.addUnclaimedStudent({ name: "Present Trial", enrolment: "none" });
    await claim(s, kid);
    await s.bookTrial(kid, "2028-02-05");

    const sess = await s.addSession("2028-02-05");
    await s.mark(sess, "present");
    await s.mark(sess, "present", kid);
    await s.completeMonth("2028-02");

    await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", billing_month: "2028-02", now: s.now,
    });

    const inv = await getInvoice(s.db, s.parentId, "2028-02");
    assertEquals(inv!.gross, 60, "present is a normal lesson at the class rate");
  } finally {
    await s.teardown();
  }
});
