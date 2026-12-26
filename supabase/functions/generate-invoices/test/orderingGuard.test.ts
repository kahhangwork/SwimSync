
import {
  assert,
  assertEquals,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import { computeMarkableFloor, earliestBlockingEarlierMonth } from "../orderingGuard.ts";
import { newScenario, svcSeeingOnly, type Scenario, unreadable } from "./helpers.ts";

const CLOCK = new Date("2021-04-08T02:00:00Z");
const M1 = "2021-01";
const M2 = "2021-02";
const M3 = "2021-03";
const PRESENT_DATE: Record<string, string> = {
  [M1]: "2021-01-02",
  [M2]: "2021-02-06",
  [M3]: "2021-03-06",
};

async function seedBillable(s: Scenario, month: string): Promise<void> {
  const sid = await s.addSession(PRESENT_DATE[month]);
  await s.mark(sid, "present");
  await s.completeMonth(month, undefined, CLOCK);
}

async function seedAllCancelled(s: Scenario, month: string): Promise<void> {
  await s.completeMonth(month, undefined, CLOCK);
}

function bill(
  s: Scenario,
  month: string | undefined,
  opts: { mode?: string; force?: boolean } = {}
) {
  return generateInvoices(s.db, {
    tenant_id: s.tenantId,
    mode: opts.mode ?? "manual",
    force: opts.force ?? false,
    ...(month ? { billing_month: month } : {}),
    now: CLOCK,
  });
}

async function isSealed(s: Scenario, month: string): Promise<boolean> {
  const { data } = await s.db
    .from("billing_periods")
    .select("billing_month")
    .eq("tenant_id", s.tenantId)
    .eq("billing_month", month)
    .maybeSingle();
  return data !== null;
}


Deno.test("floor: nothing sealed → LEAST(calendar floor, created_at)", () => {
  assertEquals(computeMarkableFloor(CLOCK, [], "2020-08-01"), "2020-08-01");
  assertEquals(computeMarkableFloor(CLOCK, [], "2021-03-20"), "2021-03-01");
});

Deno.test("floor: one seal → month after it, when earlier than the calendar", () => {
  assertEquals(computeMarkableFloor(CLOCK, ["2021-01"], "2020-08-01"), "2021-02-01");
});

Deno.test("floor: seal term never exceeds the calendar floor (LEAST)", () => {
  assertEquals(computeMarkableFloor(CLOCK, ["2021-01", "2021-02"], "2020-08-01"), "2021-03-01");
  assertEquals(computeMarkableFloor(CLOCK, ["2021-03"], "2020-08-01"), "2021-03-01");
});


Deno.test("P1 arm 1: an earlier BILLABLE unsealed month blocks, names the earliest", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await seedBillable(s, M3);
    const res = await bill(s, M3, { force: true });
    assertEquals(res.status, "earlier_month_unbilled");
    assertEquals(res.earlier_unbilled_month, M1);
    assertEquals(res.invoices_created ?? 0, 0);
    assertEquals(await isSealed(s, M3), false);
  } finally {
    await s.teardown();
  }
});

Deno.test("P1 arm 2: an earlier UNMARKED month (>= floor) blocks, names it", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });
    assertEquals(await isSealed(s, M1), true);
    await seedBillable(s, M3);
    const res = await bill(s, M3, { force: true });
    assertEquals(res.status, "earlier_month_unbilled");
    assertEquals(res.earlier_unbilled_month, M2);
    assertEquals(await isSealed(s, M3), false);
  } finally {
    await s.teardown();
  }
});


Deno.test("P2: an earlier ALL-CANCELLED month does NOT block (skippable)", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });
    await seedAllCancelled(s, M2);
    await seedBillable(s, M3);
    const res = await bill(s, M3, { force: true });
    assertEquals(res.status, "complete — billing month sealed");
    assertEquals(await isSealed(s, M3), true);
    assertEquals(await isSealed(s, M2), false);
  } finally {
    await s.teardown();
  }
});

Deno.test("P2: an EMPTY month before the enrolment does not block", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M2}-01` });
  try {
    await s.db.from("tenants").update({ created_at: `${M1}-01T00:00:00+08:00` })
      .eq("id", s.tenantId).throwOnError();
    await seedBillable(s, M2);
    await bill(s, M2, { force: true });
    assertEquals(await isSealed(s, M2), true);
    await seedBillable(s, M3);
    const res = await bill(s, M3, { force: true });
    assertEquals(res.status, "complete — billing month sealed");
  } finally {
    await s.teardown();
  }
});


Deno.test("below-floor: an unmarked month beneath the floor does NOT block", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await s.addSession(PRESENT_DATE[M1]);
    await s.db.from("billing_periods")
      .insert({ tenant_id: s.tenantId, billing_month: M2 }).throwOnError();
    assertEquals(await isSealed(s, M2), true);

    await seedBillable(s, M3);
    const res = await bill(s, M3, { force: true });
    assertEquals(res.status, "complete — billing month sealed");
    assertEquals(await isSealed(s, M3), true);
  } finally {
    await s.teardown();
  }
});


Deno.test("P3: billing the blocker releases the later month", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });
    await seedBillable(s, M3);
    assertEquals((await bill(s, M3, { force: true })).earlier_unbilled_month, M2);
    await seedBillable(s, M2);
    const m2 = await bill(s, M2, { force: true });
    assertEquals(m2.status, "complete — billing month sealed");
    const m3 = await bill(s, M3, { force: true });
    assertEquals(m3.status, "complete — billing month sealed");
    assertEquals(await isSealed(s, M3), true);
  } finally {
    await s.teardown();
  }
});


Deno.test("P4/RISK3: in-order billing is unaffected — each month seals cleanly", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    for (const m of [M1, M2, M3]) {
      await seedBillable(s, m);
      const res = await bill(s, m, { force: true });
      assertEquals(res.status, "complete — billing month sealed", `month ${m}`);
      assertEquals(await isSealed(s, m), true);
    }
  } finally {
    await s.teardown();
  }
});

Deno.test("RISK3 prod-shape: one sealed month, then the next in order — no block", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });
    await seedBillable(s, M2);
    const res = await bill(s, M2, { force: true });
    assertEquals(res.status, "complete — billing month sealed");
  } finally {
    await s.teardown();
  }
});


Deno.test("force: true does NOT bypass the ordering guard", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await seedBillable(s, M3);
    const res = await bill(s, M3, { mode: "manual", force: true });
    assertEquals(res.status, "earlier_month_unbilled");
  } finally {
    await s.teardown();
  }
});

Deno.test("cron shape (no billing_month, auto) hits the guard identically", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await seedBillable(s, M3);
    const res = await bill(s, undefined, { mode: "auto" });
    assertEquals(res.status, "earlier_month_unbilled");
    assertEquals(res.earlier_unbilled_month, M1);
  } finally {
    await s.teardown();
  }
});

Deno.test("isolation: a blocked tenant does not stop a clean tenant in one cron run", async () => {
  const blocked = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  const clean = await newScenario({ price: 30, enrolledAt: `${M3}-01` });
  try {
    await seedBillable(blocked, M1);
    await seedBillable(blocked, M3);
    await seedBillable(clean, M3);

    const res = await generateInvoices(svcSeeingOnly([blocked.tenantId, clean.tenantId]), { mode: "auto", now: CLOCK });
    const byTenant = new Map(
      (res.per_tenant ?? []).map((r) => [r.tenant_id, r])
    );
    assertEquals(byTenant.get(blocked.tenantId)?.status, "earlier_month_unbilled");
    assertEquals(
      byTenant.get(clean.tenantId)?.status,
      "complete — billing month sealed"
    );
    assertEquals(await isSealed(clean, M3), true);
    assertEquals(await isSealed(blocked, M3), false);
  } finally {
    await clean.teardown();
    await blocked.teardown();
  }
});


Deno.test("cross-check: guard blocks EXACTLY the month the engine calls incomplete", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });

    const engineOnM2 = await bill(s, M2, { force: true });
    assertEquals(engineOnM2.status, "incomplete_attendance");
    assertEquals(await isSealed(s, M2), false);

    await seedBillable(s, M3);
    const guardOnM3 = await bill(s, M3, { force: true });
    assertEquals(guardOnM3.status, "earlier_month_unbilled");
    assertEquals(guardOnM3.earlier_unbilled_month, M2);
  } finally {
    await s.teardown();
  }
});

Deno.test("cross-check: an all-cancelled month the engine SEALS never blocks", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });

    await seedAllCancelled(s, M2);
    const engineOnM2 = await bill(s, M2, { force: true });
    assertEquals(engineOnM2.sealed, true);

    await s.db.from("billing_periods").delete()
      .eq("tenant_id", s.tenantId).eq("billing_month", M2);
    await seedBillable(s, M3);
    const guardOnM3 = await bill(s, M3, { force: true });
    assertEquals(guardOnM3.status, "complete — billing month sealed");
  } finally {
    await s.teardown();
  }
});

async function cancelInAdvance(s: Scenario, date: string): Promise<string> {
  const { data, error } = await s.db
    .from("lesson_sessions")
    .insert({
      class_id: s.classId,
      session_date: date,
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: s.coachProfileId,
      cancellation_reason: `test cancel ${s.tag}`,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`cancelInAdvance: ${error?.message}`);
  return data.id as string;
}

Deno.test("§7.415: an advance-cancelled lesson in an earlier unsealed month does not refuse a later month", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  let cancelled: string | null = null;
  try {
    await seedBillable(s, M1);
    await bill(s, M1, { force: true });
    cancelled = await cancelInAdvance(s, "2021-02-20");
    await seedAllCancelled(s, M2);

    const engineOnM2 = await bill(s, M2, { force: true });
    assertEquals(engineOnM2.sealed, true, "control: the engine calls M2 complete");
    await s.db.from("billing_periods").delete()
      .eq("tenant_id", s.tenantId).eq("billing_month", M2);

    await seedBillable(s, M3);
    const res = await bill(s, M3, { force: true });
    assertEquals(
      res.status,
      "complete — billing month sealed",
      `guard refused ${res.earlier_unbilled_month}: an advance-cancelled lesson read as unmarked (§7.415)`,
    );
  } finally {
    if (cancelled) {
      await s.db.from("attendance").delete().eq("lesson_session_id", cancelled);
      await s.db.from("lesson_sessions").delete().eq("id", cancelled);
    }
    await s.teardown();
  }
});

Deno.test("an earlier-month guard outage refuses billing with a retry message", async () => {
  const broken = {
    from: () => {
      throw new Error("stubbed outage");
    },
  } as unknown as Scenario["db"];
  await assertRejects(
    () => earliestBlockingEarlierMonth(broken, "11111111-1111-4111-8111-111111111111", M3, CLOCK),
    Error,
    "Try again.",
  );
});

Deno.test("an earlier month stops blocking after its only charge is settled outside", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    assertEquals(await earliestBlockingEarlierMonth(s.db, s.tenantId, M2, CLOCK), M1);
    await s.settle(s.studentId, { through: PRESENT_DATE[M1] });
    assertEquals(await isSealed(s, M1), false);
    assertEquals(await earliestBlockingEarlierMonth(s.db, s.tenantId, M2, CLOCK), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("an earlier month whose missed lesson charges can't be read stops the run", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedAllCancelled(s, M1);
    await s.db.from("attendance").update({ status: "absent" }).eq("student_id", s.studentId).throwOnError();
    await seedBillable(s, M2);
    const res = await generateInvoices(unreadable(s.db, "absence_decisions"), { tenant_id: s.tenantId, billing_month: M2, mode: "manual", force: true, now: CLOCK });
    assertEquals(res.status, "missed_lessons_unreadable");
    assertEquals(res.message, `Could not check ${M1} for lesson charges, so no invoices were made. Try again.`);
    const { count } = await s.db.from("invoices").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId);
    assertEquals(count, 0);
  } finally {
    await s.teardown();
  }
});

Deno.test("missed lesson charges that can't be read for the month being billed refuse that school alone", async () => {
  const s = await newScenario({ price: 30, enrolledAt: `${M1}-01` });
  try {
    await seedBillable(s, M1);
    await s.db.from("attendance").update({ status: "absent" }).eq("student_id", s.studentId).throwOnError();
    const res = await generateInvoices(unreadable(s.db, "absence_decisions"), { tenant_id: s.tenantId, billing_month: M1, mode: "manual", now: CLOCK });
    assertEquals([res.tenant_id, res.status], [s.tenantId, "missed_lessons_unreadable"]);
    assertEquals(res.message, `Could not check ${M1} for lesson charges, so no invoices were made. Try again.`);
    const { count } = await s.db.from("invoices").select("id", { count: "exact", head: true }).eq("tenant_id", s.tenantId);
    assertEquals(count, 0);
  } finally {
    await s.teardown();
  }
});

Deno.test("a school whose missed lesson charges can't be read doesn't stop the schools after it", async () => {
  const one = await newScenario({ price: 30, enrolledAt: `${M3}-01` });
  try {
    const two = await newScenario({ price: 30, enrolledAt: `${M3}-01` });
    try {
      const [first, second] = [one, two].sort((a, b) => a.tenantId.localeCompare(b.tenantId));
      await seedBillable(first, M3);
      await seedBillable(second, M3);
      await first.db.from("attendance").update({ status: "absent" }).eq("student_id", first.studentId).throwOnError();
      const db = svcSeeingOnly([first.tenantId, second.tenantId]);
      const res = await generateInvoices(unreadable(db, "absence_decisions", first.tenantId), { mode: "auto", now: CLOCK });
      assertEquals(res.per_tenant?.map((r) => [r.tenant_id, r.status]), [
        [first.tenantId, "missed_lessons_unreadable"],
        [second.tenantId, "complete — billing month sealed"],
      ]);
      assertEquals([await isSealed(first, M3), await isSealed(second, M3)], [false, true]);
    } finally {
      await two.teardown();
    }
  } finally {
    await one.teardown();
  }
});

Deno.test("an open month with a late line must reach recovery before later billing", async () => {
  const s = await newScenario({ price: 30, enrolledAt: M1 + "-01" });
  try {
    const day = PRESENT_DATE[M1];
    const sess = await s.addSession(day);
    await s.mark(sess, "present");
    const guest = await s.addUnclaimedStudent({ name: "Joining sibling", enrolment: "trial", on: day });
    await s.mark(sess, "trial_paid", guest);
    await s.completeMonth(M1, undefined, CLOCK);
    const partial = await bill(s, M1);
    assertEquals([partial.invoices_created, partial.sealed], [1, false]);
    await s.db.from("parent_students").insert({ parent_id: s.parentId, student_id: guest }).throwOnError();
    assertEquals(await earliestBlockingEarlierMonth(s.db, s.tenantId, M2, CLOCK), M1);
    assertEquals((await bill(s, M1)).sealed, true);
    assertEquals(await earliestBlockingEarlierMonth(s.db, s.tenantId, M2, CLOCK), null);
  } finally {
    await s.teardown();
  }
});

Deno.test("a settlement read failure stops only the school needing that read", async () => {
  const one = await newScenario({ price: 30, enrolledAt: M3 + "-01" });
  try {
    const two = await newScenario({ price: 30, enrolledAt: M3 + "-01" });
    try {
      const [first, second] = [one, two].sort((a, b) => a.tenantId.localeCompare(b.tenantId));
      await seedBillable(first, M3);
      await seedAllCancelled(second, M3);
      const db = svcSeeingOnly([first.tenantId, second.tenantId]);
      const res = await generateInvoices(unreadable(db, "student_settlements"), { mode: "auto", now: CLOCK });
      assertEquals(res.per_tenant?.map((r) => [r.tenant_id, r.status]), [
        [first.tenantId, "tenant_unreadable"],
        [second.tenantId, "complete — billing month sealed"],
      ]);
      assertEquals([await isSealed(first, M3), await isSealed(second, M3)], [false, true]);
    } finally {
      await two.teardown();
    }
  } finally {
    await one.teardown();
  }
});

Deno.test("an earlier invoice without a confirmed seal must be closed before later billing", async () => {
  const s = await newScenario({ price: 30, enrolledAt: M1 + "-01" });
  try {
    await seedBillable(s, M1);
    const done = await bill(s, M1);
    assertEquals([done.invoices_created, done.sealed], [1, true]);
    await s.db.from("billing_periods").delete().eq("tenant_id", s.tenantId).eq("billing_month", M1).throwOnError();
    assertEquals(await earliestBlockingEarlierMonth(s.db, s.tenantId, M2, CLOCK), M1);
    assertEquals((await bill(s, M1)).sealed, true);
    assertEquals(await earliestBlockingEarlierMonth(s.db, s.tenantId, M2, CLOCK), null);
  } finally {
    await s.teardown();
  }
});
