
import { assert, assertEquals } from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

async function leave(s: Scenario, at: string, studentId?: string, classId?: string) {
  const { error } = await s.db
    .from("student_class_enrolments")
    .update({ is_active: false, unenrolled_at: at })
    .eq("student_id", studentId ?? s.studentId)
    .eq("class_id", classId ?? s.classId);
  if (error) throw new Error(`leave: ${error.message}`);
}

async function retire(s: Scenario, on: string) {
  const { error } = await s.db
    .from("classes")
    .update({ is_active: false, deactivated_at: `${on}T12:00:00+08:00` })
    .eq("id", s.classId);
  if (error) throw new Error(`retire: ${error.message}`);
}

function bill(s: Scenario, month: string, now: Date = s.now!) {
  return generateInvoices(s.db, {
    tenant_id: s.tenantId,
    mode: "manual",
    billing_month: month,
    now,
  });
}

const blockedDates = (res: { blocking?: { session_date: string }[] }) =>
  (res.blocking ?? []).map((b) => b.session_date).sort();

Deno.test("T1: an untouched lesson inside a departed child's span BLOCKS, on an active class", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2018-06") });
  try {
    const sat1 = await s.addSession("2018-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2018-06-12T12:00:00+08:00");

    const res = await bill(s, "2018-06");

    assertEquals(res.status, "incomplete_attendance");
    assert(!res.sealed, "the month must not seal over the 9th");
    assertEquals(blockedDates(res), ["2018-06-09"], "exactly the 9th — not the 16th onwards");
  } finally {
    await s.teardown();
  }
});

Deno.test("T1b: a departed child with NO attendance rows in the month still blocks", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2018-06") });
  try {
    await leave(s, "2018-06-12T12:00:00+08:00");

    const res = await bill(s, "2018-06");

    assertEquals(res.status, "incomplete_attendance");
    assert(!res.sealed);
    assertEquals(blockedDates(res), ["2018-06-02", "2018-06-09"]);
  } finally {
    await s.teardown();
  }
});

Deno.test("T2: a retired class with an unmarked lesson in a departed child's span blocks", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2018-06") });
  try {
    const sat1 = await s.addSession("2018-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2018-06-12T12:00:00+08:00");
    await retire(s, "2018-06-14");

    const res = await bill(s, "2018-06");

    assertEquals(res.status, "incomplete_attendance");
    assert(!res.sealed);
    assertEquals(blockedDates(res), ["2018-06-09"], "nothing after the retirement date");
  } finally {
    await s.teardown();
  }
});

Deno.test("T3: a departed child's span, fully marked, bills what they attended and seals", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2018-06") });
  try {
    const sat1 = await s.addSession("2018-06-02");
    await s.mark(sat1, "present");
    const sat2 = await s.addSession("2018-06-09");
    await s.mark(sat2, "absent");
    await leave(s, "2018-06-12T12:00:00+08:00");

    const res = await bill(s, "2018-06");

    assertEquals(res.sealed, true);
    assertEquals(res.parents_deferred, 0);
    assertEquals((await getInvoice(s.db, s.parentId, "2018-06"))?.gross, 40);
  } finally {
    await s.teardown();
  }
});

Deno.test("T4: a span closed in an earlier month leaves this month untouched (no seal from nothing)", async () => {
  const s = await newScenario({
    price: 40,
    billing: monthEnded("2018-06"),
    enrolledAt: "2018-05-01",
  });
  try {
    await s.completeMonth("2018-05");
    await leave(s, "2018-05-20T12:00:00+08:00");

    const res = await bill(s, "2018-06");

    assertEquals(res.status, "nothing_to_bill");
    assertEquals(res.sealed, false);
    assertEquals(res.classes_still_incomplete ?? 0, 0);
  } finally {
    await s.teardown();
  }
});

Deno.test("T4 (with a second class that bills): seals, and the emptied class is not incomplete", async () => {
  const s = await newScenario({
    price: 40,
    billing: monthEnded("2018-06"),
    enrolledAt: "2018-05-01",
    secondClass: { price: 30 },
  });
  try {
    await s.completeMonth("2018-05");
    await s.completeMonth("2018-05", s.classId2);
    await leave(s, "2018-05-20T12:00:00+08:00");
    const sun1 = await s.addSession("2018-06-03", s.classId2);
    await s.mark(sun1, "present", s.studentId2);
    await s.completeMonth("2018-06", s.classId2);

    const res = await bill(s, "2018-06");

    assertEquals(res.sealed, true);
    assertEquals(res.classes_still_incomplete ?? 0, 0);
    assertEquals((await getInvoice(s.db, s.parentId, "2018-06"))?.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("T5: billing a later month is refused while an earlier one holds a closed-span gap", async () => {
  const s = await newScenario({
    price: 40,
    billing: monthEnded("2018-05"),
    enrolledAt: "2018-04-01",
    secondClass: { price: 30 },
  });
  try {
    await s.db.from("tenants").update({ created_at: "2018-04-01T00:00:00+08:00" }).eq("id", s.tenantId).throwOnError();
    await leave(s, "2018-04-12T12:00:00+08:00");
    await s.completeMonth("2018-04", s.classId2);
    const may = await s.addSession("2018-05-06", s.classId2);
    await s.mark(may, "present", s.studentId2);
    await s.completeMonth("2018-05", s.classId2);

    const res = await bill(s, "2018-05");
    assertEquals(res.earlier_unbilled_month, "2018-04", JSON.stringify(res));
    assert(!res.sealed);

    const april = await bill(s, "2018-04");
    assertEquals(april.status, "incomplete_attendance");
    assertEquals(blockedDates(april), ["2018-04-07"]);
  } finally {
    await s.teardown();
  }
});

Deno.test("T6a: a child who left early on a lesson day is still expected that day (SGT, inclusive)", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2018-06") });
  try {
    const sat1 = await s.addSession("2018-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2018-06-09T07:30:00+08:00");

    const res = await bill(s, "2018-06");

    assertEquals(res.status, "incomplete_attendance");
    assertEquals(blockedDates(res), ["2018-06-09"]);
  } finally {
    await s.teardown();
  }
});

Deno.test("T6b: a child who left the evening before a lesson day is not expected at it", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2018-06") });
  try {
    const sat1 = await s.addSession("2018-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2018-06-08T23:00:00+08:00");

    const res = await bill(s, "2018-06");

    assertEquals(res.sealed, true, JSON.stringify(res.blocking));
    assertEquals((await getInvoice(s.db, s.parentId, "2018-06"))?.gross, 40);
  } finally {
    await s.teardown();
  }
});
