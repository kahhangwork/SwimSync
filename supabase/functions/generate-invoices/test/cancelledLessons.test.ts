
import { assert, assertEquals } from "https://deno.land/std@0.208.0/assert/mod.ts";
import { generateInvoices } from "../core.ts";
import {
  newScenario,
  monthEnded,
  getInvoice,
  type Scenario,
} from "./helpers.ts";

const MONTH = "2029-02";
const SATS = ["2029-02-03", "2029-02-10", "2029-02-17"] as const;
const CANCELLED = "2029-02-24";

async function cancelSession(
  s: Scenario,
  date: string,
  classId?: string
): Promise<string> {
  const { data, error } = await s.db
    .from("lesson_sessions")
    .insert({
      class_id: classId ?? s.classId,
      session_date: date,
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: s.coachProfileId,
      cancellation_reason: `test cancel ${s.tag}`,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`cancelSession: ${error?.message}`);
  return data.id as string;
}

async function dropSession(s: Scenario, id: string) {
  await s.db.from("attendance").delete().eq("lesson_session_id", id);
  await s.db.from("lesson_sessions").delete().eq("id", id);
}

async function addHomeClass(s: Scenario, dayOfWeek = "sunday"): Promise<string> {
  const { data, error } = await s.db
    .from("classes")
    .insert({
      coach_id: s.coachId,
      title: `Home ${s.tag}`,
      day_of_week: dayOfWeek,
      start_time: "10:00",
      end_time: "11:00",
      location_id: s.locationId,
      price_per_lesson: 30,
      category_id: s.categoryId,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`addHomeClass: ${error?.message}`);
  return data.id as string;
}

Deno.test("cancelled lesson: a cancelled date with nothing on it neither blocks nor bills", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded(MONTH) });
  let cancelled: string | null = null;
  try {
    for (const d of SATS) {
      const id = await s.addSession(d);
      await s.mark(id, "present");
    }
    const blocked = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: false, billing_month: MONTH, now: s.now });
    assertEquals(blocked.status, "incomplete_attendance", "control: the untouched 24th blocks");
    assertEquals(blocked.blocking![0].session_date, CANCELLED);

    cancelled = await cancelSession(s, CANCELLED);

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: false, billing_month: MONTH, now: s.now });
    assert(res.status !== "incomplete_attendance", "the cancelled 24th no longer blocks");
    assertEquals(res.invoices_created, 1);
    assert(res.sealed, "a month whose only gap is a cancelled lesson is complete, and seals");
    const inv = await getInvoice(s.db, s.parentId, MONTH);
    assertEquals(inv!.gross, 90, "three lessons billed; the cancelled one bills nothing");
  } finally {
    if (cancelled) await dropSession(s, cancelled);
    await s.teardown();
  }
});

Deno.test("⚠ RISK 1: a cancelled date that ALSO holds a live make-up booking BLOCKS the month — never sealed over", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded(MONTH) });
  let cancelled: string | null = null;
  let homeClassId: string | null = null;
  let guest: string | null = null;
  try {
    for (const d of SATS) {
      const id = await s.addSession(d);
      await s.mark(id, "present");
    }
    homeClassId = await addHomeClass(s);
    guest = await s.addUnclaimedStudent({ name: `Guest ${s.tag}`, classId: homeClassId, enrolment: "ongoing" });
    await s.completeMonth(MONTH, homeClassId);

    cancelled = await cancelSession(s, CANCELLED);
    await s.bookMakeup(guest, CANCELLED, { homeClassId, classId: s.classId });

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: true, billing_month: MONTH, now: s.now });
    assertEquals(res.status, "incomplete_attendance",
      "a live guest on a cancelled date is an unmarked expected child — the month must BLOCK");
    assertEquals(res.invoices_created, 0);
    assert(!res.sealed, "and it must not seal (a sealed month's lesson can never be billed, §11.6)");
    const hit = (res.blocking ?? []).find((b) => b.class_id === s.classId && b.session_date === CANCELLED);
    assert(hit, "the block names the host class on the cancelled date");
    assertEquals(hit!.unmarked_student_count, 1, "exactly the guest — the enrolled child is NOT expected at a cancelled lesson");
  } finally {
    if (guest) {
      await s.db.from("makeup_bookings").delete().eq("student_id", guest);
    }
    if (cancelled) await dropSession(s, cancelled);
    await s.teardown();
    if (homeClassId) {
      await s.db.from("attendance").delete().in(
        "lesson_session_id",
        ((await s.db.from("lesson_sessions").select("id").eq("class_id", homeClassId)).data ?? []).map((r) => r.id)
      );
      await s.db.from("lesson_sessions").delete().eq("class_id", homeClassId);
      await s.db.from("student_class_enrolments").delete().eq("class_id", homeClassId);
      await s.db.from("class_rates").delete().eq("class_id", homeClassId);
      await s.db.from("classes").delete().eq("id", homeClassId);
      if (guest) await s.db.from("students").delete().eq("id", guest);
    }
  }
});

Deno.test("the engine does not depend on B1: attendance rows on a cancelled session still bill", async () => {
  const s = await newScenario({ price: 30, billing: monthEnded(MONTH) });
  let cancelled: string | null = null;
  try {
    for (const d of SATS) {
      const id = await s.addSession(d);
      await s.mark(id, "present");
    }
    cancelled = await cancelSession(s, CANCELLED);
    await s.mark(cancelled, "present");

    const res = await generateInvoices(s.db, {
      tenant_id: s.tenantId, mode: "manual", force: false, billing_month: MONTH, now: s.now });
    assert(res.status !== "incomplete_attendance", "nothing blocks: every expected child is marked");
    assertEquals(res.invoices_created, 1);
    const inv = await getInvoice(s.db, s.parentId, MONTH);
    assertEquals(inv!.gross, 120, "all four present rows bill, the cancel flag notwithstanding");
  } finally {
    if (cancelled) await dropSession(s, cancelled);
    await s.teardown();
  }
});
