
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import { getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

async function addJoiner(
  s: Scenario,
  opts: { name: string; enrolledAt: string; unenrolledAt?: string }
): Promise<string> {
  const { data: student, error } = await s.db
    .from("students")
    .insert({
      full_name: opts.name,
      tenant_id: s.tenantId,
      assignment_status: "assigned",
    })
    .select("id")
    .single();
  if (error || !student) throw new Error(`addJoiner: ${error?.message}`);

  const { error: psErr } = await s.db
    .from("parent_students")
    .insert({ parent_id: s.parentId, student_id: student.id });
  if (psErr) throw new Error(`addJoiner link: ${psErr.message}`);

  const { error: eErr } = await s.db.from("student_class_enrolments").insert({
    student_id: student.id,
    class_id: s.classId,
    enrolled_at: opts.enrolledAt,
    unenrolled_at: opts.unenrolledAt ?? null,
    is_active: !opts.unenrolledAt,
  });
  if (eErr) throw new Error(`addJoiner enrolment: ${eErr.message}`);

  return student.id as string;
}


Deno.test("a child who joins mid-month does not block the month", async () => {
  const s = await newScenario({ billing: monthEnded("2026-04") });
  try {
    const w1 = await s.addSession("2026-04-04");
    const w2 = await s.addSession("2026-04-11");
    const w3 = await s.addSession("2026-04-18");
    const w4 = await s.addSession("2026-04-25");

    for (const sess of [w1, w2, w3, w4]) await s.mark(sess, "present");

    const joiner = await addJoiner(s, {
      name: "Joined Mid Month",
      enrolledAt: "2026-04-15",
    });
    await s.mark(w3, "present", joiner);
    await s.mark(w4, "present", joiner);

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2026-04",
      now: s.now,
    });

    assertEquals(res.status, "complete — billing month sealed");
    assertEquals(res.invoices_created, 1);

    const inv = await getInvoice(s.db, s.parentId, "2026-04");
    assertEquals(inv!.gross, 180);
  } finally {
    await s.teardown();
  }
});


Deno.test("a child who leaves mid-month is not expected at later lessons", async () => {
  const s = await newScenario({ billing: monthEnded("2026-05") });
  try {
    const w1 = await s.addSession("2026-05-02");
    const w2 = await s.addSession("2026-05-09");
    const w3 = await s.addSession("2026-05-16");
    const w4 = await s.addSession("2026-05-23");
    const w5 = await s.addSession("2026-05-30");

    for (const sess of [w1, w2, w3, w4, w5]) await s.mark(sess, "present");

    const leaver = await addJoiner(s, {
      name: "Left Mid Month",
      enrolledAt: "2026-04-01",
      unenrolledAt: "2026-05-10",
    });
    await s.mark(w1, "present", leaver);
    await s.mark(w2, "present", leaver);

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2026-05",
      now: s.now,
    });

    assertEquals(res.status, "complete — billing month sealed");
    const inv = await getInvoice(s.db, s.parentId, "2026-05");
    assertEquals(inv!.gross, 210);
  } finally {
    await s.teardown();
  }
});


Deno.test("TRIPWIRE: an ordinary month with no joiners bills byte-identically", async () => {
  const s = await newScenario({ billing: monthEnded("2026-06") });
  try {
    const sessions = [];
    for (const d of ["2026-06-06", "2026-06-13", "2026-06-20", "2026-06-27"]) {
      sessions.push(await s.addSession(d));
    }
    await s.mark(sessions[0], "present");
    await s.mark(sessions[1], "absent");
    await s.mark(sessions[2], "present");
    await s.mark(sessions[3], "cancelled_rain");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId,
      mode: "manual",
      billing_month: "2026-06",
      now: s.now,
    });

    assertEquals(res.status, "complete — billing month sealed");
    assertEquals(res.invoices_created, 1);
    assertEquals(res.parents_deferred, 0);

    const inv = await getInvoice(s.db, s.parentId, "2026-06");
    assertEquals(inv!.gross, 60);
    assertEquals(inv!.credit_applied, 0);
    assertEquals(inv!.net, 60);
  } finally {
    await s.teardown();
  }
});
