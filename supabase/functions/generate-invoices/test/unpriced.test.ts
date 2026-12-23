import { assertEquals, assertStringIncludes } from "jsr:@std/assert@1";
import { generateInvoices } from "../core.ts";
import { unpricedClasses } from "../domain/unpriced.ts";
import { toRunRows } from "../runLog.ts";
import type { InvoiceItem } from "../types.ts";
import { getInvoice, monthEnded, newScenario, type Scenario } from "./helpers.ts";

const MONTH = "2027-10";
const SAT_1 = "2027-10-02";
const SAT_2 = "2027-10-09";
const SUN_1 = "2027-10-03";

const run = (s: Scenario, extra: { force?: boolean; mode?: "auto" | "manual" } = {}) =>
  generateInvoices(s.db, { tenant_id: s.tenantId, mode: "manual", billing_month: MONTH, now: s.now, ...extra });

async function isSealed(s: Scenario): Promise<boolean> {
  const { data } = await s.db.from("billing_periods").select("billing_month")
    .eq("tenant_id", s.tenantId).eq("billing_month", MONTH).maybeSingle().throwOnError();
  return data !== null;
}

Deno.test("a lesson in a class priced S$0 stops the whole month, and force does not get past it", async () => {
  const s = await newScenario({ price: 30, secondClass: { price: 0 }, billing: monthEnded(MONTH) });
  try {
    await s.mark(await s.addSession(SAT_1), "present");
    await s.mark(await s.addSession(SUN_1, s.classId2), "present", s.studentId2);
    await s.completeMonth(MONTH);
    await s.completeMonth(MONTH, s.classId2);

    for (const extra of [{}, { force: true }, { mode: "auto" as const }, { force: true, mode: "auto" as const }]) {
      const res = await run(s, extra);
      assertEquals(res.status, "class_without_price");
      assertEquals(res.invoices_created, 0);
      assertEquals(res.sealed, false);
      assertEquals(res.unpriced, [{
        class_id: s.classId2!,
        class_title: `Class2 ${s.tag}`,
        day_of_week: "sunday",
        start_time: "10:00:00",
        coach_name: `Coach ${s.tag}`,
        first_session_date: SUN_1,
        lessons: 1,
      }]);
      assertStringIncludes(res.message!, `Class2 ${s.tag} (1 lesson) is still priced S$0.`);
      assertEquals(toRunRows(res, {}).length, 1, "the refusal is kept in the month's run log");
    }
    assertEquals(await getInvoice(s.db, s.parentId, MONTH), null, "nobody is billed, not even for the priced class");
    assertEquals(await isSealed(s), false);
  } finally {
    await s.teardown();
  }
});

Deno.test("a price dated from the first unpriced lesson clears the stop and bills every lesson", async () => {
  const s = await newScenario({ price: 0, billing: monthEnded(MONTH) });
  try {
    await s.mark(await s.addSession(SAT_2), "present");
    await s.mark(await s.addSession(SAT_1), "present");
    await s.completeMonth(MONTH);
    await s.setRate({ from: SAT_2, price: 25 });

    const half = await run(s);
    assertEquals(half.status, "class_without_price");
    assertEquals(half.unpriced!.map((u) => [u.first_session_date, u.lessons]), [[SAT_1, 1]]);

    await s.setRate({ from: SAT_1, price: 20 });
    const res = await run(s);
    assertEquals(res.sealed, true);
    assertEquals((await getInvoice(s.db, s.parentId, MONTH))!.gross, 45);
  } finally {
    await s.teardown();
  }
});

Deno.test("two unpriced lessons are counted and dated from the earlier one, whatever order they were saved in", async () => {
  const s = await newScenario({ price: 0, billing: monthEnded(MONTH) });
  try {
    await s.mark(await s.addSession(SAT_2), "present");
    await s.mark(await s.addSession(SAT_1), "present");
    await s.completeMonth(MONTH);
    const res = await run(s);
    assertEquals(res.unpriced!.map((u) => [u.first_session_date, u.lessons]), [[SAT_1, 2]]);
  } finally {
    await s.teardown();
  }
});

Deno.test("the first date is the earliest lesson even when a later one is read first, as a make-up elsewhere can be", () => {
  const TADPOLES = {
    class_id: "c", class_title: "Tadpoles", day_of_week: "saturday", start_time: "09:00:00", coach_name: "Ann",
  };
  const lesson = (lesson_session_id: string, session_date: string) => ({
    ...TADPOLES, student_id: "s", lesson_session_id, session_date,
  });
  const lessons = [lesson("later", SAT_2), lesson("earlier", SAT_1)];
  const billed = new Map([["p", lessons as unknown as InvoiceItem[]]]);
  assertEquals(unpricedClasses(lessons, billed, new Set()), [{ ...TADPOLES, first_session_date: SAT_1, lessons: 2 }]);
});

Deno.test("a S$0 class with nothing billable does not stop the month", async () => {
  const s = await newScenario({ price: 30, secondClass: { price: 0 }, billing: monthEnded(MONTH) });
  try {
    await s.mark(await s.addSession(SAT_1), "present");
    await s.completeMonth(MONTH);
    await s.completeMonth(MONTH, s.classId2);
    const res = await run(s);
    assertEquals(res.sealed, true);
    assertEquals((await getInvoice(s.db, s.parentId, MONTH))!.gross, 30);
  } finally {
    await s.teardown();
  }
});

Deno.test("a lesson a package already paid for does not stop the month in a S$0 class", async () => {
  const s = await newScenario({ price: 0, billing: monthEnded(MONTH) });
  try {
    const { data: prod } = await s.db.from("package_products").insert({
      tenant_id: s.tenantId, name: `Zero ${s.tag}`, category_id: null, lesson_count: 4,
      rate_per_lesson: 25, validity_weeks: 52,
    }).select("id").single().throwOnError();
    await s.db.from("parent_packages").insert({
      tenant_id: s.tenantId, parent_id: s.parentId, product_id: prod!.id, status: "active",
      confirmed_at: "2027-10-01T04:00:00Z", start_date: "2027-10-01",
    }).throwOnError();
    const session = await s.addSession(SAT_1);
    await s.mark(session, "present");
    const { data: draws } = await s.db.from("package_applications").select("id")
      .eq("lesson_session_id", session).is("reversed_at", null).throwOnError();
    assertEquals(draws!.length, 1, "fixture: the package paid for the lesson");
    await s.completeMonth(MONTH);

    const res = await run(s);
    assertEquals(res.sealed, true);
    assertEquals(res.unpriced, undefined);
  } finally {
    await s.teardown();
  }
});

Deno.test("a paid trial stops the month only when it falls back to a S$0 class price", async () => {
  const s = await newScenario({ price: 0, billing: monthEnded(MONTH) });
  try {
    await s.bookTrial(s.studentId, SAT_1);
    await s.mark(await s.addSession(SAT_1), "trial_paid");
    await s.completeMonth(MONTH);

    assertEquals((await run(s)).status, "class_without_price");

    await s.setTrialRate(s.categoryId, 12, "2027-01-01");
    const res = await run(s);
    assertEquals(res.sealed, true);
    assertEquals((await getInvoice(s.db, s.parentId, MONTH))!.gross, 12);
  } finally {
    await s.teardown();
  }
});

Deno.test("a make-up guest's S$0 home class is the one named, not the class they visited", async () => {
  const s = await newScenario({ price: 30, secondClass: { price: 0 }, billing: monthEnded(MONTH) });
  try {
    await s.bookMakeup(s.studentId2!, SAT_1, { homeClassId: s.classId2!, classId: s.classId });
    const visited = await s.addSession(SAT_1);
    await s.mark(visited, "present");
    await s.mark(visited, "present", s.studentId2);
    await s.completeMonth(MONTH);
    await s.completeMonth(MONTH, s.classId2);

    const res = await run(s);
    assertEquals(res.unpriced!.map((u) => [u.class_id, u.class_title, u.first_session_date]), [
      [s.classId2!, `Class2 ${s.tag}`, SAT_1],
    ]);
  } finally {
    await s.teardown();
  }
});

Deno.test("a family already invoiced for the month does not stop it", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded(MONTH) });
  try {
    const kid = await s.addUnclaimedStudent({ name: "Walk In", enrolment: "none" });
    await s.bookTrial(kid, SAT_1);
    const session = await s.addSession(SAT_1);
    await s.mark(session, "present");
    await s.mark(session, "trial_paid", kid);
    await s.completeMonth(MONTH);
    const first = await run(s);
    assertEquals([first.invoices_created, first.sealed, first.unclaimed_billable], [1, false, 1]);

    await s.setRate({ from: SAT_1, price: 0 });
    const again = await run(s);
    assertEquals(again.unpriced, undefined, "the invoiced family's lesson can't be billed again, so it can't be billed at S$0");
    assertEquals([again.sealed, again.unclaimed_billable], [false, 1]);
  } finally {
    await s.teardown();
  }
});

Deno.test("a stop for S$0 still names the children with no parent to bill", async () => {
  const s = await newScenario({ price: 0, billing: monthEnded(MONTH) });
  try {
    const kid = await s.addUnclaimedStudent({ name: "Walk In", enrolment: "none" });
    await s.bookTrial(kid, SAT_1);
    const session = await s.addSession(SAT_1);
    await s.mark(session, "present");
    await s.mark(session, "trial_paid", kid);
    await s.completeMonth(MONTH);
    const res = await run(s);
    assertEquals(res.status, "class_without_price");
    assertEquals([res.unclaimed_billable, res.unclaimed_students?.map((u) => u.student_id)], [1, [kid]]);
  } finally {
    await s.teardown();
  }
});
