
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import {
  getInvoice,
  monthEnded,
  newScenario,
  type Scenario,
} from "./helpers.ts";

async function retire(s: Scenario, on: string, classId?: string) {
  const { error } = await s.db
    .from("classes")
    .update({ is_active: false, deactivated_at: `${on}T12:00:00+08:00` })
    .eq("id", classId ?? s.classId);
  if (error) throw new Error(error.message);
}

Deno.test("inactive class with a live enrolment and NO sessions does not block the month", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    await retire(s, "2029-05-20");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(
      res.status === "incomplete_attendance",
      false,
      "a retired class with nothing recorded must not block the month — there is no screen that could ever clear it",
    );
    assertEquals(res.classes_still_incomplete ?? 0, 0, "and nothing is incomplete");
  } finally {
    await s.teardown();
  }
});

Deno.test("a class retired at month end still bills the lessons it taught", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sess = await s.addSession("2029-06-02");
    await s.mark(sess, "present");
    await s.completeMonth("2029-06");

    await retire(s, "2029-06-30");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(res.sealed, true, "the month still seals");
    const inv = await getInvoice(s.db, s.parentId, "2029-06");
    assertEquals(inv!.gross, 40, "the taught lesson bills — this is the underbill BACKLOG #6 filed");
  } finally {
    await s.teardown();
  }
});

Deno.test("a lesson unmarked BEFORE deactivation still blocks the month", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sess = await s.addSession("2029-06-02");
    await s.mark(sess, "present");
    await retire(s, "2029-06-20");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(
      res.status,
      "incomplete_attendance",
      "lessons due before the class was retired are still owed marks",
    );
    assertEquals(res.sealed, false, "and the month must not seal over them");
  } finally {
    await s.teardown();
  }
});

Deno.test("a lesson date after deactivation is not expected", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    for (const d of ["2029-06-02", "2029-06-09"]) {
      const sess = await s.addSession(d);
      await s.mark(sess, "present");
    }
    await retire(s, "2029-06-12");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(res.sealed, true, "the weeks it was not running are not gaps");
    const inv = await getInvoice(s.db, s.parentId, "2029-06");
    assertEquals(inv!.gross, 80, "two taught lessons, and only two");
  } finally {
    await s.teardown();
  }
});

Deno.test("the legacy inactive-with-no-date shape cannot be created at all", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sess = await s.addSession("2029-06-02");
    await s.mark(sess, "present");

    const { error } = await s.db
      .from("classes")
      .update({ is_active: false })
      .eq("id", s.classId);

    assertEquals(
      error?.code,
      "23514",
      "retiring a class without recording WHEN must be refused by the database, not merely avoided by the UI",
    );

    const { data: after } = await s.db
      .from("classes")
      .select("is_active, deactivated_at")
      .eq("id", s.classId)
      .single();
    assertEquals(after!.is_active, true, "the class is untouched");
    assertEquals(after!.deactivated_at, null, "and no date was written either");
  } finally {
    await s.teardown();
  }
});

Deno.test("a class retired after its only child LEFT mid-month still bills the lesson they attended, and seals", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sat1 = await s.addSession("2029-06-02");
    await s.mark(sat1, "present");
    const sat2 = await s.addSession("2029-06-09");
    await s.mark(sat2, "absent");

    const { error } = await s.db
      .from("student_class_enrolments")
      .update({ is_active: false, unenrolled_at: "2029-06-10T12:00:00+08:00" })
      .eq("student_id", s.studentId)
      .eq("class_id", s.classId);
    if (error) throw new Error(error.message);
    await retire(s, "2029-06-12");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2029-06",
      now: s.now,
    });

    assertEquals(res.sealed, true, "nothing is owed a mark, so the month seals");
    const inv = await getInvoice(s.db, s.parentId, "2029-06");
    assertEquals(inv?.gross, 40, "the attended lesson bills; the absent one does not");
  } finally {
    await s.teardown();
  }
});
