// A CLOSED ENROLMENT SPAN STILL OWES ITS LESSONS A MARK — Wave 11 #13.
//
// docs/plans/WAVE11_CLOSED_SPAN_PROJECTION_PLAN.md. The engine projected a
// class's weekday only when someone was enrolled TODAY (`activeStudentIds`), so
// a class whose last child had LEFT — or a retired class — projected nothing:
// an untouched lesson inside the departed child's span had no session row, was
// invisible to the gate, and the month SEALED over it. A sealed month's lesson
// can never be billed afterwards (§11.6) — a silent, permanent underbill.
// class_unmarked_lesson_pairs (the Billing months page) always projected over
// closed spans, so the database and the engine disagreed (§7.18).
//
// Each discriminating test names the single revert that turns it RED (§7.25).
// Every `unenrolled_at` here is a pinned +08:00 literal, never the wall clock
// (fixtureGuard.test.ts enforces that).
//
// June 2029 Saturdays (the scenario class's default weekday): 2, 9, 16, 23, 30.

import { assert, assertEquals } from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

/** Close an enrolment the way close_student_enrolment() does — both columns. */
async function leave(s: Scenario, at: string, studentId?: string, classId?: string) {
  const { error } = await s.db
    .from("student_class_enrolments")
    .update({ is_active: false, unenrolled_at: at })
    .eq("student_id", studentId ?? s.studentId)
    .eq("class_id", classId ?? s.classId);
  if (error) throw new Error(`leave: ${error.message}`);
}

/** Retire a class the way deactivate_class() does — both columns. */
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

// ── T1 — the bug, on an ACTIVE class ─────────────────────────────────────────
// RED with tally.ts's projection reverted to `activeStudentIds.length`: nobody
// is active, so nothing is projected, the 2nd is marked, and the month seals
// over the untouched 9th.
Deno.test("T1: an untouched lesson inside a departed child's span BLOCKS, on an active class", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sat1 = await s.addSession("2029-06-02");
    await s.mark(sat1, "present");
    // The 9th: the child was there, nobody opened the lesson — no session row.
    await leave(s, "2029-06-12T12:00:00+08:00");

    const res = await bill(s, "2029-06");

    assertEquals(res.status, "incomplete_attendance");
    assert(!res.sealed, "the month must not seal over the 9th");
    assertEquals(blockedDates(res), ["2029-06-09"], "exactly the 9th — not the 16th onwards");
  } finally {
    await s.teardown();
  }
});

// ── T1b — pins skip guard 2's third term ─────────────────────────────────────
// No attendance at all, so the class is in neither `billableStudentIds` nor
// `bookingsByDate`. RED with the projection fixed but the guard's third term
// (a date a span child is owed a mark) removed: the class is skipped whole.
Deno.test("T1b: a departed child with NO attendance rows in the month still blocks", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    await leave(s, "2029-06-12T12:00:00+08:00");

    const res = await bill(s, "2029-06");

    assertEquals(res.status, "incomplete_attendance");
    assert(!res.sealed);
    assertEquals(blockedDates(res), ["2029-06-02", "2029-06-09"]);
  } finally {
    await s.teardown();
  }
});

// ── T2 — the reachable shape since 20261211000100: a RETIRED class ───────────
// Written directly: deactivate_class()'s refusal 3 refuses to retire a class
// that still owes a mark, which is exactly the state under test. RED with the
// projection reverted.
Deno.test("T2: a retired class with an unmarked lesson in a departed child's span blocks", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sat1 = await s.addSession("2029-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2029-06-12T12:00:00+08:00");
    await retire(s, "2029-06-14");

    const res = await bill(s, "2029-06");

    assertEquals(res.status, "incomplete_attendance");
    assert(!res.sealed);
    assertEquals(blockedDates(res), ["2029-06-09"], "nothing after the retirement date");
  } finally {
    await s.teardown();
  }
});

// ── T3 — negative: a closed span fully marked bills and seals ────────────────
Deno.test("T3: a departed child's span, fully marked, bills what they attended and seals", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sat1 = await s.addSession("2029-06-02");
    await s.mark(sat1, "present");
    const sat2 = await s.addSession("2029-06-09");
    await s.mark(sat2, "absent");
    await leave(s, "2029-06-12T12:00:00+08:00");

    const res = await bill(s, "2029-06");

    assertEquals(res.sealed, true);
    assertEquals(res.parents_deferred, 0);
    assertEquals((await getInvoice(s.db, s.parentId, "2029-06"))?.gross, 40);
  } finally {
    await s.teardown();
  }
});

// ── T4 — the vacuous-seal pin ────────────────────────────────────────────────
// A span that closed in an EARLIER month projects June dates no span covers.
// The class must have no bearing on June: not blocking, and — the part a naive
// guard term (`!enrolmentSpans.length`) breaks — not counted as "complete",
// which would seal a month that reckoned with nothing (§11.6's silent side).
Deno.test("T4: a span closed in an earlier month leaves this month untouched (no seal from nothing)", async () => {
  const s = await newScenario({
    price: 40,
    billing: monthEnded("2029-06"),
    enrolledAt: "2029-05-01",
  });
  try {
    // May is reckoned with first (rained off) — otherwise its untouched lessons
    // inside the span would, correctly, make the ordering guard refuse June.
    await s.completeMonth("2029-05");
    await leave(s, "2029-05-20T12:00:00+08:00");

    const res = await bill(s, "2029-06");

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
    billing: monthEnded("2029-06"),
    enrolledAt: "2029-05-01",
    secondClass: { price: 30 },
  });
  try {
    await s.completeMonth("2029-05");
    await s.completeMonth("2029-05", s.classId2);
    await leave(s, "2029-05-20T12:00:00+08:00");
    // Class 2 meets on Sundays: 3, 10, 17, 24 June 2029.
    const sun1 = await s.addSession("2029-06-03", s.classId2);
    await s.mark(sun1, "present", s.studentId2);
    await s.completeMonth("2029-06", s.classId2);

    const res = await bill(s, "2029-06");

    assertEquals(res.sealed, true);
    assertEquals(res.classes_still_incomplete ?? 0, 0);
    assertEquals((await getInvoice(s.db, s.parentId, "2029-06"))?.gross, 30);
  } finally {
    await s.teardown();
  }
});

// ── T5 — the ordering guard sees the closed span too ─────────────────────────
// April 2029 Saturdays: 7, 14, 21, 28. The child leaves on the 12th with the
// 7th untouched and NO attendance at all in April, so ARM 1 (unbilled revenue)
// cannot fire — only ARM 2 (an unmarked expected lesson) can. Class 2 keeps
// April complete and makes May billable. RED with ONLY orderingGuard.ts
// reverted (the engine fixed): May then bills over April's gap.
Deno.test("T5: billing a later month is refused while an earlier one holds a closed-span gap", async () => {
  const s = await newScenario({
    price: 40,
    billing: monthEnded("2029-05"),
    enrolledAt: "2029-04-01",
    secondClass: { price: 30 },
  });
  try {
    await leave(s, "2029-04-12T12:00:00+08:00");
    // Class 2 (Sundays): April complete with nothing billable, May billable.
    await s.completeMonth("2029-04", s.classId2);
    const may = await s.addSession("2029-05-06", s.classId2);
    await s.mark(may, "present", s.studentId2);
    await s.completeMonth("2029-05", s.classId2);

    const res = await bill(s, "2029-05");
    assertEquals(res.earlier_unbilled_month, "2029-04", JSON.stringify(res));
    assert(!res.sealed);

    // Cross-check: the engine itself, on April, names the same gap.
    const april = await bill(s, "2029-04");
    assertEquals(april.status, "incomplete_attendance");
    assertEquals(blockedDates(april), ["2029-04-07"]);
  } finally {
    await s.teardown();
  }
});

// ── T6 — `until` is the SINGAPORE date, inclusive ────────────────────────────
// (a) Left at 07:30 SGT on the 9th — still the 8th in UTC. The child was
// enrolled ON the 9th, so the untouched 9th blocks. RED if tally.ts takes the
// UTC slice of unenrolled_at (§7.7): the span would end on the 8th.
Deno.test("T6a: a child who left early on a lesson day is still expected that day (SGT, inclusive)", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sat1 = await s.addSession("2029-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2029-06-09T07:30:00+08:00");

    const res = await bill(s, "2029-06");

    assertEquals(res.status, "incomplete_attendance");
    assertEquals(blockedDates(res), ["2029-06-09"]);
  } finally {
    await s.teardown();
  }
});

// (b) Left at 23:00 SGT on the 8th — the day BEFORE the lesson. Not expected.
Deno.test("T6b: a child who left the evening before a lesson day is not expected at it", async () => {
  const s = await newScenario({ price: 40, billing: monthEnded("2029-06") });
  try {
    const sat1 = await s.addSession("2029-06-02");
    await s.mark(sat1, "present");
    await leave(s, "2029-06-08T23:00:00+08:00");

    const res = await bill(s, "2029-06");

    assertEquals(res.sealed, true, JSON.stringify(res.blocking));
    assertEquals((await getInvoice(s.db, s.parentId, "2029-06"))?.gross, 40);
  } finally {
    await s.teardown();
  }
});
