import type { FamilyRows } from "../domain/family";

export const TODAY = "2026-12-23";
export const SCHOOL = "school-splash";

const place = { name: "Sengkang Swimming Complex", address: "57 Anchorvale Road, Singapore 544964", notes: "Meet at the teaching pool" };
const coach = { profiles: { full_name: "Daniel Lim" } };

export const STROKE = {
  id: "stroke", title: "Stroke School", tenant_id: SCHOOL, day_of_week: "saturday" as const, start_time: "09:00:00", end_time: "09:45:00",
  colour: "sky", category_id: "group", is_active: true, locations: place, coaches: coach,
};
export const FINS = {
  id: "fins", title: "Little Fins", tenant_id: SCHOOL, day_of_week: "thursday" as const, start_time: "17:00:00", end_time: "17:45:00",
  colour: "orange", category_id: "group", is_active: true, locations: place, coaches: coach,
};

const skills = (level: string, labels: string[]) => labels.map((label, i) => ({ id: `${level}-${i + 1}`, label, sort_order: i + 1 }));
const enrolled = (cls: typeof STROKE | typeof FINS) => ({ is_active: true, enrolled_at: "2026-08-01T09:00:00+08:00", classes: cls });

const past = (id: string, cls: typeof STROKE | typeof FINS, student: string, date: string, status: string) => ({
  id, class_id: cls.id, session_date: date, start_time: cls.start_time,
  classes: { title: cls.title, colour: cls.colour, tenant_id: SCHOOL },
  attendance: [{ student_id: student, status: status as never }],
});

const item = (id: string, date: string) => ({
  id, student_id: "ben", student_name: "Ben Tan", class_title: "Little Fins", session_date: date, amount: 40, attendance_status: "present" as const,
});

const invoice = (id: string, month: string, reference: string, dates: string[], over: object = {}) => ({
  id, tenant_id: SCHOOL, reference_number: reference, billing_month: month, gross_amount: 40 * dates.length, package_applied: 0,
  referral_discount: 0, credit_applied: 0, balance_adjustment: 0, net_amount: 40 * dates.length, status: "paid" as const, paid_at: null as string | null,
  paid_claimed_at: null as string | null, not_received_at: null as string | null, due_date: "2027-01-06", is_overdue: false,
  invoice_items: dates.map((d, i) => item(`${id}-${i}`, d)), ...over,
});

export const AVA_PACK = {
  id: "ava-pack", tenant_id: SCHOOL, name: "10 lessons", category_id: "group", lesson_count: 10, rate_per_lesson: 35, total_value: 350,
  amount_payable: 350, discount_amount: 0, status: "active", offered_by: null as string | null, start_date: "2026-11-28" as string | null,
  expires_on: "2027-03-20" as string | null, no_expiry: false, requested_at: "2026-11-27T10:00:00+08:00",
  confirmed_at: "2026-11-28T10:00:00+08:00" as string | null, cancelled_at: null as string | null, paid_claimed_at: null as string | null, not_received_at: null as string | null,
  reference_number: "PKG-2026-0031", holiday_extension_days: 0, cancel_extension_days: 0, carried_over_start: null as string | null,
  student_id: "ava" as string | null, class_categories: { name: "group" } as { name: string } | null,
};

export function sampleFamily(): FamilyRows {
  return {
    parent: {
      id: "parent-1",
      parent_tenant_balances: [{ tenant_id: SCHOOL, credit_balance: 0 }],
      parent_students: [
        {
          students: {
            id: "ava", full_name: "Ava Tan", date_of_birth: "2018-05-14", tenant_id: SCHOOL, is_active: true,
            tenant_levels: {
              label: "Level 3", note: null,
              tenant_level_skills: skills("l3", ["Freestyle, 25 m", "Backstroke, 25 m", "Side breathing", "Treading water, 1 minute", "Breaststroke kick"]),
            },
            student_class_enrolments: [enrolled(STROKE)],
          },
        },
        {
          students: {
            id: "ben", full_name: "Ben Tan", date_of_birth: "2021-09-02", tenant_id: SCHOOL, is_active: true,
            tenant_levels: {
              label: "Level 1", note: null,
              tenant_level_skills: skills("l1", ["Blowing bubbles", "Floating on the front", "Floating on the back", "Kicking with a board", "Jumping in"]),
            },
            student_class_enrolments: [enrolled(FINS)],
          },
        },
      ],
    },
    schools: [
      {
        tenant_id: SCHOOL, is_active: true, referral_code: "REF-ER4BU", referral_code_disabled_at: null,
        tenants: {
          display_name: "Splash Swim School", contact_phone: "+6561234567", referral_enabled: true,
          referral_discount_type: "amount", referral_discount_value: 20,
          referral_invoice_enabled: false, referral_invoice_discount_type: null as string | null, referral_invoice_discount_value: null as number | null,
        },
      },
    ],
    trials: [],
    makeups: [],
    notices: [],
    holidays: [],
    sessions: [
      {
        class_id: "fins", session_date: "2026-12-24", start_time: "17:00:00", end_time: "17:45:00", off_schedule_reason: null,
        cancelled_at: "2026-12-22T09:00:00+08:00", cancellation_reason: "Pool closed for maintenance",
      },
    ],
    past: [
      past("p1", STROKE, "ava", "2026-12-19", "present"), past("p2", FINS, "ben", "2026-12-17", "present"),
      past("p3", STROKE, "ava", "2026-12-12", "present"), past("p4", FINS, "ben", "2026-12-10", "cancelled_rain"),
      past("p5", STROKE, "ava", "2026-12-05", "present"), past("p6", FINS, "ben", "2026-12-03", "absent"),
      past("p7", STROKE, "ava", "2026-11-28", "present"), past("p8", FINS, "ben", "2026-11-26", "present"),
    ],
    coaches: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ lesson_session_id: `p${n}`, coach_name: "Daniel Lim" })),
    prices: [{ class_id: "stroke", price_per_lesson: 45 }, { class_id: "fins", price_per_lesson: 40 }],
    pastLimit: 200,
    scales: [
      { id: "learning", tenant_id: SCHOOL, rank: 1, label: "Not yet" },
      { id: "done", tenant_id: SCHOOL, rank: 2, label: "Done" },
    ],
    progress: ["l3-1", "l3-2", "l3-3"].map((skill_id) => ({ student_id: "ava", skill_id, grade_level_id: "done" }))
      .concat(["l1-1", "l1-2"].map((skill_id) => ({ student_id: "ben", skill_id, grade_level_id: "done" }))),
    claims: [],
    invoices: [
      invoice("inv-nov", "2026-11", "INV-2026-0142", ["2026-11-05", "2026-11-12", "2026-11-19", "2026-11-26"], { status: "outstanding" }),
      invoice("inv-oct", "2026-10", "INV-2026-0117", ["2026-10-01", "2026-10-08", "2026-10-15", "2026-10-22", "2026-10-29"], { paid_at: "2026-11-04T10:00:00+08:00" }),
      invoice("inv-sep", "2026-09", "INV-2026-0098", ["2026-09-03", "2026-09-10", "2026-09-17", "2026-09-24"], { paid_at: "2026-10-03T10:00:00+08:00" }),
    ],
    packages: [{ ...AVA_PACK }],
    balances: [
      {
        parent_package_id: "ava-pack", parent_id: "parent-1", tenant_id: SCHOOL, name: "10 lessons", category_id: "group", rate_per_lesson: 35,
        lesson_count: 10, total_value: 350, expires_on: "2027-03-20", value_remaining: 210, live_value_remaining: 210, live_lessons_remaining: 6,
      },
    ],
    terms: [],
    products: [
      { id: "ten", tenant_id: SCHOOL, name: "10 lessons", lesson_count: 10, rate_per_lesson: 35, validity_weeks: 16, no_expiry: false, single_child: true, referral_discount_type: null as string | null, referral_discount_value: null as number | null, class_categories: { name: "group" } },
      { id: "five", tenant_id: SCHOOL, name: "5 lessons", lesson_count: 5, rate_per_lesson: 38, validity_weeks: 8, no_expiry: false, single_child: true, referral_discount_type: null as string | null, referral_discount_value: null as number | null, class_categories: { name: "group" } },
    ],
    credits: [],
    rewards: [],
  };
}
