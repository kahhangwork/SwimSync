
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import { getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

async function emptyTheClass(s: Scenario, on: string, classId?: string) {
  const { error } = await s.db
    .from("student_class_enrolments")
    .update({ is_active: false, unenrolled_at: `${on}T12:00:00+08:00` })
    .eq("class_id", classId ?? s.classId);
  if (error) throw new Error(error.message);
}

Deno.test("an unmarked guest in a class with no active enrolments BLOCKS the month", async () => {
  const s = await newScenario({
    price: 40,
    secondClass: { price: 50 },
    billing: monthEnded("2029-06"),
  });
  try {
    await emptyTheClass(s, "2029-05-20");

    const sess2 = await s.addSession("2029-06-02", s.classId2!);
    await s.mark(sess2, "present", s.studentId2!);
    await s.completeMonth("2029-06", s.classId2!, s.now);

    await s.bookMakeup(s.studentId2!, "2029-06-09", {
      homeClassId: s.classId2!,
      classId: s.classId,
    });

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(
      res.sealed,
      false,
      "the month must NOT seal — sealing over an unmarked guest makes that lesson permanently unbillable",
    );

    const blockedHere = (res.blocking ?? []).filter(
      (b) => b.class_id === s.classId,
    );
    assertEquals(
      blockedHere.length,
      1,
      "the GUEST-ONLY class is what blocks — not class 2, which is complete",
    );
    assertEquals(
      blockedHere[0].session_date,
      "2029-06-09",
      "and it names the guest's own lesson date",
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("a guest-only class blocks even when it is the only class with anything in it", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    await emptyTheClass(s, "2029-05-20");
    await s.bookMakeup(s.studentId, "2029-06-09", {
      homeClassId: s.classId,
      classId: s.classId,
    });

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(res.sealed, false, "an unmarked guest holds the month open");
    assertEquals(
      (res.blocking ?? []).some((b) => b.session_date === "2029-06-09"),
      true,
      "and the date is reported, so the admin can act on it",
    );
  } finally {
    await s.teardown();
  }
});

Deno.test("a class with nothing at all — no enrolments, no sessions, no bookings — still does not block", async () => {
  const s = await newScenario({
    price: 40,
    secondClass: { price: 50 },
    billing: monthEnded("2029-06"),
  });
  try {
    await emptyTheClass(s, "2029-05-20");

    const sess2 = await s.addSession("2029-06-02", s.classId2!);
    await s.mark(sess2, "present", s.studentId2!);
    await s.completeMonth("2029-06", s.classId2!, s.now);

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(
      (res.blocking ?? []).filter((b) => b.class_id === s.classId).length,
      0,
      "an empty class is not a gap — widening the guard must not widen what BLOCKS",
    );
    assertEquals(res.sealed, true, "and the month completes normally");
  } finally {
    await s.teardown();
  }
});

Deno.test("a MARKED guest in a class with no active enrolments is billed", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    await emptyTheClass(s, "2029-05-20");
    await s.bookMakeup(s.studentId, "2029-06-09", {
      homeClassId: s.classId,
      classId: s.classId,
    });

    const sess = await s.addSession("2029-06-09");
    await s.mark(sess, "present");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(res.sealed, true, "nothing is owed a mark any more");
    const inv = await getInvoice(s.db, s.parentId, "2029-06");
    assertEquals(
      inv!.gross,
      40,
      "the guest's lesson is invoiced at the home class's rate — it used to vanish entirely",
    );
  } finally {
    await s.teardown();
  }
});
