import { assertEquals } from "jsr:@std/assert@1";
import { tallyClasses, type TallyInput } from "../domain/tally.ts";

const CLASS_ID = "class-sat";
const CATEGORY = "cat-group";

type TrialRates = NonNullable<TallyInput["trialRates"]>;

function tallyInput(dates: string[], trialRates: TrialRates): TallyInput {
  return {
    tenantId: "tenant-1",
    monthStart: "2026-12-01",
    monthEnd: "2026-12-31",
    todayDate: "2027-01-02",
    log: [],
    classes: [{
      id: CLASS_ID,
      title: "Sat Beginners",
      price_per_lesson: 30,
      day_of_week: "saturday",
      start_time: "09:00:00",
      is_active: true,
      deactivated_at: null,
      coaches: null,
    }] as unknown as TallyInput["classes"],
    makeupRows: [],
    classRates: [{
      id: "rate-1", class_id: CLASS_ID, price_per_lesson: 30, paid_coach_id: "coach-1", effective_from: "2000-01-01",
    }],
    trialRates,
    sessionsByClass: new Map([[CLASS_ID, dates.map((d) => ({
      id: `session-${d}`, class_id: CLASS_ID, session_date: d, cancelled_at: null,
    }))]]),
    bookingsByClass: new Map([[CLASS_ID, dates.map((d) => ({
      id: `booking-${d}`, class_id: CLASS_ID, session_date: d, student_id: `child-${d}`, category_id: CATEGORY,
    }))]]) as unknown as TallyInput["bookingsByClass"],
    enrolmentsByClass: new Map(),
    attendanceBySession: new Map(dates.map((d) => [`session-${d}`, [{
      id: `mark-${d}`, lesson_session_id: `session-${d}`, student_id: `child-${d}`, status: "trial_paid" as const,
    }]])),
    parentStudentsByStudent: new Map(dates.map((d) => [`child-${d}`, [{
      id: `link-${d}`, parent_id: "parent-1", student_id: `child-${d}`,
    }]])),
    studentNameById: new Map(dates.map((d) => [`child-${d}`, `Child ${d}`])),
    chargedMisses: new Set(),
  };
}

function paidTrialItems(dates: string[], trialRates: TrialRates) {
  return tallyClasses(tallyInput(dates, trialRates)).parentItems.get("parent-1") ?? [];
}

const paidTrialsOn = (dates: string[], trialRates: TrialRates) =>
  paidTrialItems(dates, trialRates).map((i) => [i.session_date, i.amount]);

const rate = (effective_from: string, amount: number, category_id = CATEGORY) =>
  ({ category_id, rate: amount, effective_from });

Deno.test("trial price: applies from its FIRST day, and the class price holds until then", () => {
  assertEquals(
    paidTrialsOn(["2026-12-05", "2026-12-12", "2026-12-19"], [rate("2026-12-12", 18)]),
    [["2026-12-05", 30], ["2026-12-12", 18], ["2026-12-19", 18]],
  );
});

Deno.test("trial price: the newest price in force wins, whatever order the rows arrive in", () => {
  const rates = [rate("2026-01-01", 15), rate("2026-12-12", 18), rate("2026-06-01", 16)];
  const dates = ["2026-12-05", "2026-12-12", "2026-12-19"];
  const expected = [["2026-12-05", 16], ["2026-12-12", 18], ["2026-12-19", 18]];
  assertEquals(paidTrialsOn(dates, rates), expected);
  assertEquals(paidTrialsOn(dates, rates.toReversed()), expected);
});

Deno.test("trial price: another class type's price is never used", () => {
  assertEquals(
    paidTrialsOn(["2026-12-12"], [rate("2026-01-01", 15), rate("2026-12-01", 99, "cat-private")]),
    [["2026-12-12", 15]],
  );
});

Deno.test("price check: a paid trial names its class only when the class price was used", () => {
  assertEquals(
    paidTrialItems(["2026-12-05", "2026-12-12"], [rate("2026-12-12", 18)]).map((i) => [i.amount, i.price_class_id]),
    [[30, CLASS_ID], [18, null]],
  );
});

function missItems(charged: string[]) {
  const dates = ["2026-12-05", "2026-12-12", "2026-12-19", "2026-12-26"];
  const { parentItems, unclaimedAttendance, classesComplete } = tallyClasses({
    ...tallyInput(dates, []),
    bookingsByClass: new Map(),
    enrolmentsByClass: new Map([[CLASS_ID, dates.map((d) => ({
      id: `enrol-${d}`, class_id: CLASS_ID, student_id: `child-${d}`,
      enrolled_at: "2026-12-01", unenrolled_at: null, is_active: true,
    }))]]) as unknown as TallyInput["enrolmentsByClass"],
    attendanceBySession: new Map(dates.map((d) => [`session-${d}`, dates.map((k) => ({
      id: `mark-${d}-${k}`, lesson_session_id: `session-${d}`, student_id: `child-${k}`, status: "absent" as const,
    }))])),
    chargedMisses: new Set(charged),
  });
  return {
    items: (parentItems.get("parent-1") ?? []).map((i) => [i.session_date, i.student_id, i.attendance_status, i.amount]),
    unclaimed: unclaimedAttendance.length,
    classesComplete,
  };
}

Deno.test("missed lesson: billed at the class price only where the database charged that child for that lesson", () => {
  assertEquals(missItems(["session-2026-12-05:child-2026-12-05"]).items, [
    ["2026-12-05", "child-2026-12-05", "absent", 30],
  ]);
});

Deno.test("missed lesson: nothing is billed when no miss was charged", () => {
  assertEquals(missItems([]), { items: [], unclaimed: 0, classesComplete: 1 });
});
