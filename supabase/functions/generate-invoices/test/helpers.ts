// Test helpers for the generate-invoices integration tests.
// These run against the LOCAL Supabase stack (supabase start) using a
// service-role client (bypasses RLS) to seed and assert. Each scenario creates
// its own coach/parent/class with unique ids and tears itself down, so tests
// don't collide and leave the DB as they found it.
//
// Env: SUPABASE_URL (default local) + SERVICE_ROLE_KEY (from `supabase status`).
// The provided ./test.sh wrapper exports both automatically.

import {
  createClient,
  type SupabaseClient,
} from "npm:@supabase/supabase-js@2.110.2";
import {
  APP_TIMEZONE,
  dateInTimeZone,
  earliestEnrolmentDate,
  expectedLessonDates,
} from "../dates.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "http://127.0.0.1:54321";
const SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY") ?? "";

if (!SERVICE_ROLE_KEY) {
  throw new Error(
    "SERVICE_ROLE_KEY is required. Run via ./test.sh, or export it from `supabase status -o env`."
  );
}

export function svc(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * A billing month paired with the clock that makes it billable.
 *
 * WHY THIS EXISTS. The engine refuses a billing month that has not ENDED, so a
 * test's billing month and its notion of "now" are no longer independent — they
 * are one fact. Before this, tests hardcoded months (2026-07, 2027-11, 2028-02)
 * and ran against the REAL system clock, which meant a test's meaning changed
 * as the calendar advanced. That is `docs/GOTCHAS.md` §7.25 at suite scale: a test can
 * pass for the wrong reason, and a green suite hides it.
 *
 * The months themselves are arbitrary — newScenario() gives every test its own
 * tenant and its own parents, so UNIQUE(parent_id, billing_month) can never
 * collide across tests. What matters is only the RELATIONSHIP between the month
 * and the clock, which is what this type makes inseparable.
 */
export type BillingWindow = {
  /** The month under test, "YYYY-MM". */
  billingMonth: string;
  /** An instant at which `billingMonth` is billable (or deliberately isn't). */
  now: Date;
  /** An enrolment date before the month starts, so the whole month's expected
   *  lessons derive. Expected-lesson derivation is floored at the earliest
   *  enrolment. */
  enrolledAt: string;
};

/** Last calendar day of a "YYYY-MM". */
function lastDayOf(billingMonth: string): number {
  const [y, m] = billingMonth.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

/**
 * Build the clock for a billing month.
 *
 * SGT is UTC+8 with no DST, so the SGT wall-clock times below are expressed as
 * UTC by subtracting 8 hours. Date.UTC normalises the underflow, which is why
 * `Date.UTC(y, m, 1, -8)` is the correct spelling of "midnight SGT on the 1st"
 * and not a bug.
 *
 * `at` picks the instant, and the two boundary values are the whole point —
 * they pin the SGT/UTC divergence that shipped twice before (§7.7, §7.12):
 *
 *   • "settled"      — the 8th of the following month, 02:00 SGT. The ordinary
 *                      case: safely past month end AND past the default run day
 *                      of 7, so it is valid for auto runs too.
 *   • "first-instant"— 00:00 SGT on the 1st of the following month. The EARLIEST
 *                      instant the month is billable. In UTC this is still the
 *                      previous day (16:00 UTC on the last of the month), so a
 *                      UTC-derived guard computes the wrong month here and
 *                      wrongly refuses. This row is §7.12 restated as a test.
 *   • "not-yet-ended"— 23:59 SGT on the last day of the month itself. The month
 *                      is still in progress and MUST be refused.
 */
export function monthEnded(
  billingMonth: string,
  opts: { at?: "settled" | "first-instant" | "not-yet-ended" } = {}
): BillingWindow {
  if (!/^\d{4}-\d{2}$/.test(billingMonth)) {
    throw new Error(`monthEnded: bad billing month ${billingMonth}`);
  }
  const [y, m] = billingMonth.split("-").map(Number); // m = 1..12
  const at = opts.at ?? "settled";

  let now: Date;
  if (at === "not-yet-ended") {
    // 23:59 SGT on the final day of the month itself.
    now = new Date(Date.UTC(y, m - 1, lastDayOf(billingMonth), 23 - 8, 59));
  } else if (at === "first-instant") {
    // 00:00 SGT on the 1st of the FOLLOWING month. Date.UTC rolls m over.
    now = new Date(Date.UTC(y, m, 1, -8));
  } else {
    // The 8th of the following month, 02:00 SGT.
    now = new Date(Date.UTC(y, m, 8, 2 - 8));
  }

  // Enrol from the FIRST DAY OF THE BILLING MONTH. The whole month's expected
  // lessons still derive — windowFrom is monthStart either way (core.ts:630) —
  // but no lesson is invented in the PREVIOUS month. The old default backdated a
  // full month earlier, which created a phantom unmarked prior month that the
  // engine ordering-guard (correctly, for production) reads as an earlier
  // unbilled month and blocks the current one on. Production enrolments start
  // when the customer starts, so an earlier month is genuinely empty — this
  // mirrors that. A test that needs a real prior month passes enrolledAt itself.
  const enrolledAt = `${billingMonth}-01`;

  return { billingMonth, now, enrolledAt };
}

export type Scenario = {
  db: SupabaseClient;
  tag: string;
  /** The clock this scenario runs at, when built with `billing`. Pass it to
   *  generateInvoices as `now` — never re-derive a date at the call site. */
  now?: Date;
  /** The billing month this scenario was built for, when built with `billing`. */
  billingMonth?: string;
  coachId: string;
  coachProfileId: string;
  tenantId: string;
  classId: string;
  /** The scenario's location. Classes reference `locations` by FK — a test that
   *  adds its own class sets location_id to this (never free text). */
  locationId: string;
  /** The scenario's "Default Group" — the category classId is in. */
  categoryId: string;
  /** "Default Private" — a DIFFERENT category, which classId2 uses. Lets a
   *  test put a lesson outside another category's scope. */
  categoryId2: string;
  parentId: string;
  parentProfileId: string;
  studentId: string;
  /** Second class, only when newScenario({ secondClass }) was used. */
  classId2?: string;
  /** Second child (same parent), enrolled in classId2. Must be a separate
   *  student: one student in two classes violates the one-active-enrolment
   *  constraint. */
  studentId2?: string;
  /** Create a lesson session on the given YYYY-MM-DD; returns its id.
   *  Defaults to the primary class. */
  addSession: (date: string, classId?: string) => Promise<string>;
  /** Insert or update a student's attendance for a session (an UPDATE on an
   *  already-invoiced session fires the credit-note trigger, like the app).
   *  Defaults to the primary student. */
  mark: (sessionId: string, status: string, studentId?: string) => Promise<void>;
  /** Change a class's terms from a date — a new effective-dated class_rates
   *  row, which is the ONLY thing that changes what a lesson costs or who is
   *  paid for it. Writing classes.price_per_lesson directly is display-only
   *  and deliberately has no effect on billing (20260719000700). */
  setRate: (
    opts: { from: string; price?: number; paidCoachId?: string; classId?: string },
  ) => Promise<void>;
  /** Add a student with NO parent_students row — an "unclaimed" child, the
   *  shape a coach creates at the poolside before the parent has an account.
   *
   *  `enrolment: 'trial'` closes the enrolment on its own date (the walk-in
   *  shape: billable via its attendance row, but absent from activeStudentIds
   *  so it can never block a LATER lesson). `'ongoing'` leaves it open — the
   *  existing-student-whose-parent-is-slow shape, which SHOULD block. */
  addUnclaimedStudent: (opts?: {
    name?: string;
    classId?: string;
    enrolment?: "trial" | "ongoing" | "none";
    /** Date the trial enrolment opens and closes on. Required for 'trial'. */
    on?: string;
  }) => Promise<string>;
  /** Record a settlement, the admin's "paid outside SwimSync" / "written off".
   *  Attendance on or before `through` stops blocking the seal. */
  settle: (
    studentId: string,
    opts: {
      through: string;
      kind?: "paid_outside" | "written_off";
      amount?: number;
      reversed?: boolean;
    }
  ) => Promise<string>;
  /** Book a child into ONE lesson as a trial. Creates no enrolment and no
   *  attendance — the coach marks it on the day. Snapshots the class's
   *  category, which is what the engine prices from. */
  bookTrial: (
    studentId: string,
    date: string,
    opts?: { classId?: string; categoryId?: string }
  ) => Promise<string>;
  /** Book an ENROLLED child into one lesson of another class as a make-up.
   *  Written directly (like bookTrial) — the RPC's refusals are pinned in
   *  pgTAP; the engine reads the row shape, which is what these tests cover.
   *  `homeClassId` is the snapshot the ad-hoc rate resolves from;
   *  `categoryId` the snapshot packages match against. */
  bookMakeup: (
    studentId: string,
    date: string,
    opts: { homeClassId: string; classId?: string; categoryId?: string }
  ) => Promise<string>;
  /** Set a trial price for a category, effective from a date. Insert-only. */
  setTrialRate: (
    categoryId: string,
    rate: number,
    effectiveFrom: string
  ) => Promise<void>;
  /** Current pooled credit balance for the parent. */
  creditBalance: () => Promise<number>;
  /** Per-tenant credit balance (the source of truth). */
  tenantCreditBalance: () => Promise<number>;
  /** Mark every still-unsessioned expected lesson in a month as cancelled_rain,
   *  so the month passes the completeness gate without changing gross. */
  completeMonth: (
    billingMonth: string,
    classId?: string,
    now?: Date
  ) => Promise<void>;
  teardown: () => Promise<void>;
};

async function createRoleUser(
  db: SupabaseClient,
  email: string,
  role: "coach" | "parent",
  fullName: string,
  extra?: Record<string, unknown>
): Promise<string> {
  // A staff account through the auth API needs a server-minted invitation
  // (20260927000200): the trigger no longer trusts a role in user metadata,
  // which a public signUp can set too. Same call the admin routes make.
  let invitationNonce: string | undefined;
  if (role === "coach") {
    invitationNonce = crypto.randomUUID().replaceAll("-", "") +
      crypto.randomUUID().replaceAll("-", "");
    const { error: invErr } = await db.from("staff_invitations").insert({
      nonce: invitationNonce,
      email,
      role,
      tenant_id: extra?.tenant_id,
    });
    if (invErr) throw new Error(`staff invitation failed: ${invErr.message}`);
  }
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: "password123",
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      role,
      ...(extra ?? {}),
      ...(invitationNonce ? { invitation_nonce: invitationNonce } : {}),
    },
  });
  if (error || !data.user) {
    throw new Error(`createUser(${role}) failed: ${error?.message}`);
  }
  return data.user.id;
}

/**
 * Seed a coach + class + parent + one enrolled child. Price defaults to $30.
 *
 * Pass `secondClass` to additionally seed a SECOND class (same coach) and a
 * SECOND child under the SAME parent, enrolled in it — the shape needed to
 * exercise the multi-class-parent billing path.
 */
export async function newScenario(
  opts: {
    price?: number;
    secondClass?: { price?: number };
    /** Backdate the enrolment (YYYY-MM-DD). Enrolments default to NOW(), and
     *  expected-lesson derivation is floored at the earliest enrolment — so a
     *  test billing a PAST month sees zero expected lessons unless the
     *  enrolment predates that month. Only tests that exercise the
     *  expected-vs-marked gate need this.
     *  Supplied automatically when `billing` is passed. */
    enrolledAt?: string;
    /** Class weekday; expected-lesson dates derive from it. Default saturday. */
    dayOfWeek?: string;
    /** The month under test and the clock that makes it billable — see
     *  monthEnded(). Sets `enrolledAt`, exposes `now`/`billingMonth` on the
     *  scenario, and makes completeMonth() inherit the same clock. */
    billing?: BillingWindow;
  } = {}
): Promise<Scenario> {
  const db = svc();
  const price = opts.price ?? 30;
  const tag = crypto.randomUUID().slice(0, 8);
  const dayOfWeek = opts.dayOfWeek ?? "saturday";
  const scenarioNow = opts.billing?.now;
  const billingMonth = opts.billing?.billingMonth;
  const enrolledAt = opts.enrolledAt ?? opts.billing?.enrolledAt;
  const enrolExtra = enrolledAt ? { enrolled_at: enrolledAt } : {};

  // ── A VACUOUS FIXTURE IS A HARD ERROR, NOT A QUIET PASS ──────────────────
  // The failure this prevents: a scenario whose clock and month yield ZERO
  // expected lesson dates. The completeness gate is then satisfied by having
  // nothing to check, so the test passes without exercising anything — the
  // §7.17 shape (a guard made of negatives is satisfied hardest by empty
  // input) wearing §7.25's clothes (passing for the wrong reason).
  //
  // Enforced here rather than reviewed for: a fixture that cannot be built
  // wrong cannot be got wrong later either, by anyone.
  if (opts.billing) {
    const { billingMonth: bm, now } = opts.billing;
    const monthStart = `${bm}-01`;
    const monthEnd = `${bm}-${String(lastDayOf(bm)).padStart(2, "0")}`;
    const today = dateInTimeZone(now, APP_TIMEZONE);
    const from = enrolledAt && enrolledAt > monthStart ? enrolledAt : monthStart;
    const to = today < monthEnd ? today : monthEnd;
    const due = expectedLessonDates(dayOfWeek, from, to);
    if (due.length === 0) {
      throw new Error(
        `newScenario: vacuous fixture — a ${dayOfWeek} class has ZERO expected ` +
          `lessons in ${bm} for the window ${from}..${to} (clock ${now.toISOString()}). ` +
          `The completeness gate would pass by having nothing to check, so the ` +
          `test would prove nothing. Fix the month, the weekday or the clock.`
      );
    }
  }

  // Each scenario gets its OWN tenant. Coaches now require one (the auth
  // trigger refuses to guess), and a shared tenant would let scenarios see each
  // other once the engine becomes tenant-scoped in phase 2.
  const { data: tenantRow, error: tenantErr } = await db
    .from("tenants")
    .insert({
      slug: `test-${tag}`,
      display_name: `Test Tenant ${tag}`,
      join_code: `SWIM-${tag.slice(0, 4).toUpperCase()}`,
    })
    .select("id")
    .single();
  if (tenantErr || !tenantRow) {
    throw new Error(`tenant insert failed: ${tenantErr?.message}`);
  }
  const tenantId = tenantRow.id as string;

  // Coach (trigger creates profiles + coaches row)
  const coachProfileId = await createRoleUser(
    db,
    `coach-${tag}@test.local`,
    "coach",
    `Coach ${tag}`,
    { tenant_id: tenantId }
  );
  const { data: coachRow } = await db
    .from("coaches")
    .select("id")
    .eq("profile_id", coachProfileId)
    .single();
  const coachId = coachRow!.id as string;

  // The scenario's own categories. classes.category_id is NOT NULL
  // (20260725000400) and this tenant was created inside the test, so it has
  // none of the ones the migration backfilled onto pre-existing tenants.
  // Two, matching what provision_tenant() gives a real business — the second
  // exists so a test can put a class OUTSIDE another's scope.
  const { data: cats } = await db
    .from("class_categories")
    .insert([
      { tenant_id: tenantId, name: "Default Group" },
      { tenant_id: tenantId, name: "Default Private" },
    ])
    .select("id, name");
  const categoryId = (cats ?? []).find((c) => c.name === "Default Group")!
    .id as string;
  const categoryId2 = (cats ?? []).find((c) => c.name === "Default Private")!
    .id as string;

  // The scenario's own location. Classes reference a `locations` entity by FK
  // (20260824000100); a class is set by location_id, never free text. Writing
  // location_id (not location_name) is forward-compatible: it works on the expand
  // schema and survives the contract migration that drops the free-text columns.
  const { data: loc } = await db
    .from("locations")
    .insert({ tenant_id: tenantId, name: "Test Pool" })
    .select("id")
    .single();
  const locationId = loc!.id as string;

  // Class owned by the coach
  const { data: cls } = await db
    .from("classes")
    .insert({
      coach_id: coachId,
      title: `Class ${tag}`,
      day_of_week: dayOfWeek,
      start_time: "10:00",
      end_time: "11:00",
      location_id: locationId,
      price_per_lesson: price,
      category_id: categoryId,
    })
    .select("id")
    .single();
  const classId = cls!.id as string;

  // Parent (trigger creates profiles + parents row) + child + enrolment
  const parentProfileId = await createRoleUser(
    db,
    `parent-${tag}@test.local`,
    "parent",
    `Parent ${tag}`
  );
  const { data: parentRow } = await db
    .from("parents")
    .select("id")
    .eq("profile_id", parentProfileId)
    .single();
  const parentId = parentRow!.id as string;

  const { data: stu } = await db
    .from("students")
    .insert({
      full_name: `Kid ${tag}`,
      assignment_status: "assigned",
      is_active: true,
      tenant_id: tenantId,
    })
    .select("id")
    .single();
  const studentId = stu!.id as string;

  await db.from("parent_students").insert({
    parent_id: parentId,
    student_id: studentId,
  });
  await db.from("student_class_enrolments").insert({
    student_id: studentId,
    class_id: classId,
    is_active: true,
    ...enrolExtra,
  });

  // Tracked as arrays so teardown deletes every seeded row. A leaked class is
  // not a local problem: generateInvoices scans ALL active classes with no
  // scoping, so it would pollute every later test in the suite.
  const classIds: string[] = [classId];
  const studentIds: string[] = [studentId];

  let classId2: string | undefined;
  let studentId2: string | undefined;

  if (opts.secondClass) {
    const { data: cls2 } = await db
      .from("classes")
      .insert({
        coach_id: coachId,
        title: `Class2 ${tag}`,
        day_of_week: "sunday",
        start_time: "10:00",
        end_time: "11:00",
        location_id: locationId,
        price_per_lesson: opts.secondClass.price ?? price,
        // A DIFFERENT category from class 1, deliberately. Class 2 exists so a
        // test can put a lesson outside a scoped package — that used to be
        // expressed as "no category", which categories being mandatory
        // (20260725000400) no longer allows. Different category, same meaning.
        category_id: categoryId2,
      })
      .select("id")
      .single();
    classId2 = cls2!.id as string;
    classIds.push(classId2);

    const { data: stu2 } = await db
      .from("students")
      .insert({
        full_name: `Kid2 ${tag}`,
        assignment_status: "assigned",
        is_active: true,
        tenant_id: tenantId,
      })
      .select("id")
      .single();
    studentId2 = stu2!.id as string;
    studentIds.push(studentId2);

    // Same parent — that is the whole point of the fixture.
    await db.from("parent_students").insert({
      parent_id: parentId,
      student_id: studentId2,
    });
    await db.from("student_class_enrolments").insert({
      student_id: studentId2,
      class_id: classId2,
      is_active: true,
      ...enrolExtra,
    });
  }

  const sessionIds: string[] = [];
  // Billing months this scenario could seal. Any run that finishes a month now
  // writes billing_periods — including manual ones — and teardown() does not
  // otherwise touch that table, so a leftover row makes the NEXT run of the
  // suite short-circuit on "already_complete". Derived from session dates so
  // tests get this for free.
  const billingMonths = new Set<string>();

  async function addSession(
    date: string,
    forClassId?: string
  ): Promise<string> {
    billingMonths.add(date.slice(0, 7));
    const { data: s, error } = await db
      .from("lesson_sessions")
      .insert({
        class_id: forClassId ?? classId,
        session_date: date,
        status: "completed",
      })
      .select("id")
      .single();
    if (error || !s) throw new Error(`addSession failed: ${error?.message}`);
    sessionIds.push(s.id as string);
    return s.id as string;
  }

  async function mark(
    sessionId: string,
    status: string,
    forStudentId?: string
  ): Promise<void> {
    const { error } = await db.from("attendance").upsert(
      {
        lesson_session_id: sessionId,
        student_id: forStudentId ?? studentId,
        status,
        marked_by: coachProfileId,
      },
      { onConflict: "lesson_session_id,student_id" }
    );
    if (error) throw new Error(`mark failed: ${error.message}`);
  }

  /**
   * Mark every lesson the class was DUE in `billingMonth` that has no session
   * yet as `cancelled_rain` — non-billable, so it satisfies the completeness
   * gate without changing any gross amount.
   *
   * Needed because the engine now derives expected lesson dates from the class
   * weekday: a fixture that creates one session in a month where the class met
   * four times is an INCOMPLETE month and is correctly blocked. Tests that are
   * about something else (run day, credit carry-forward) use this to say "the
   * rest of the month happened and was rained off", keeping their assertions
   * about the one lesson they care about.
   */
  async function completeMonth(
    monthToComplete: string,
    forClassId?: string,
    // Inherits the SCENARIO's clock. Two clocks that can disagree is one rule
    // with two implementations (§7.18) — see the note at `today` below.
    now: Date = scenarioNow ?? new Date()
  ): Promise<void> {
    const billingMonth = monthToComplete;
    const cid = forClassId ?? classId;

    // EVERY actively-enrolled student, not just the scenario's own: the
    // completeness gate requires a row for each of them, so a test that adds an
    // extra student to the class would otherwise be left with an incomplete
    // month and be correctly blocked.
    const { data: enrolled } = await db
      .from("student_class_enrolments")
      .select("student_id")
      .eq("class_id", cid)
      .eq("is_active", true);
    const students = (enrolled ?? []).map((e) => e.student_id as string);

    const { data: cls } = await db
      .from("classes")
      .select("day_of_week")
      .eq("id", cid)
      .single();

    const [y, m] = billingMonth.split("-").map(Number);
    const monthStart = `${billingMonth}-01`;
    const monthEnd = `${billingMonth}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`;

    const { data: enrolRows } = await db
      .from("student_class_enrolments")
      .select("enrolled_at")
      .eq("class_id", cid);
    // The engine's own helper — the SGT date, not a raw UTC slice (§7.7).
    const earliest = earliestEnrolmentDate(
      (enrolRows ?? []).map((e) => e.enrolled_at),
      APP_TIMEZONE
    );

    // MUST use the same clock the engine will run at. Completing the month
    // against a different clock derives a different set of expected lessons and
    // leaves the fixture incomplete in exactly the way the gate catches. This
    // now defaults to the scenario's own clock, so the two cannot drift apart
    // unless a caller deliberately overrides it.
    const today = dateInTimeZone(now, APP_TIMEZONE);
    const from = earliest && earliest > monthStart ? earliest : monthStart;
    const to = today < monthEnd ? today : monthEnd;

    const { data: existing } = await db
      .from("lesson_sessions")
      .select("session_date")
      .eq("class_id", cid)
      .gte("session_date", monthStart)
      .lte("session_date", monthEnd);
    const have = new Set((existing ?? []).map((s) => s.session_date as string));

    for (const date of expectedLessonDates(String(cls!.day_of_week), from, to)) {
      if (have.has(date)) continue;
      const sid = await addSession(date, cid);
      for (const stu of students) await mark(sid, "cancelled_rain", stu);
    }
  }

  /** Credit held for this parent BY THIS TENANT — the real source of truth. */
  async function tenantCreditBalance(): Promise<number> {
    const { data } = await db
      .from("parent_tenant_balances")
      .select("credit_balance")
      .eq("parent_id", parentId)
      .eq("tenant_id", tenantId)
      .maybeSingle();
    return Number(data?.credit_balance ?? 0);
  }

  /** Alias kept so existing tests read naturally. Credit is per (parent,
   *  tenant) now — the pooled parents.credit_balance column is gone. */
  async function creditBalance(): Promise<number> {
    return await tenantCreditBalance();
  }

  /** Insert new effective-dated terms for a class. Carries forward whatever is
   *  currently in force for anything not being changed, so a price change does
   *  not silently reassign the coach (or vice versa). */
  async function setRate(opts: {
    from: string;
    price?: number;
    paidCoachId?: string;
    classId?: string;
  }): Promise<void> {
    const cid = opts.classId ?? classId;

    const { data: current } = await db
      .from("class_rates")
      .select("price_per_lesson, paid_coach_id")
      .eq("class_id", cid)
      .lte("effective_from", opts.from)
      .order("effective_from", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { error } = await db.from("class_rates").upsert({
      class_id: cid,
      effective_from: opts.from,
      price_per_lesson: opts.price ?? Number(current?.price_per_lesson),
      paid_coach_id: opts.paidCoachId ?? current?.paid_coach_id ?? coachId,
    }, { onConflict: "class_id,effective_from" });

    if (error) throw new Error(`setRate: ${error.message}`);
  }

  /**
   * Remove everything this scenario created, in dependency order.
   *
   * ORDER IS LOAD-BEARING and was wrong once: billing rows were swept AFTER
   * lesson_sessions and classes, so an invoice_item still referencing a session
   * blocked the session delete, which blocked the class delete, which blocked
   * the coach, which blocked the auth user — and the tenant was left behind.
   * All of it failed SILENTLY because no error was checked.
   *
   * A leaked tenant is not a local mess: generateInvoices with no tenant_id
   * loops EVERY tenant, so leftovers become rows a later run processes.
   *
   * Sweeps are BY TENANT wherever possible, not by the ids this scenario
   * tracked — the cross-tenant fixtures deliberately create rows owned by
   * another scenario's parent inside this tenant.
   */
  async function teardown(): Promise<void> {
    // Bookings first. trial_bookings.class_id, trial_rates.category_id and
    // makeup_bookings' class/home-class/category columns are all ON DELETE
    // RESTRICT — deliberately, so a class or category cannot be deleted out
    // from under bookings that price past lessons — which means they must go
    // before the classes and categories they point at.
    await db.from("makeup_bookings").delete().eq("tenant_id", tenantId);
    await db.from("trial_bookings").delete().eq("tenant_id", tenantId);
    await db.from("trial_rates").delete().eq("tenant_id", tenantId);

    // 1. Billing first — invoice_items reference lesson_sessions.
    const { data: tNotes } = await db
      .from("credit_notes").select("id").eq("tenant_id", tenantId);
    const noteIds = (tNotes ?? []).map((r) => r.id as string);
    if (noteIds.length) {
      await db.from("credit_applications").delete().in("credit_note_id", noteIds);
      await db.from("credit_notes").delete().in("id", noteIds);
    }

    const { data: tInvoices } = await db
      .from("invoices").select("id").eq("tenant_id", tenantId);
    const invoiceIds = (tInvoices ?? []).map((r) => r.id as string);
    if (invoiceIds.length) {
      await db.from("credit_applications").delete().in("invoice_id", invoiceIds);
      await db.from("payment_records").delete().in("invoice_id", invoiceIds);
      await db.from("invoice_items").delete().in("invoice_id", invoiceIds);
      await db.from("invoices").delete().in("id", invoiceIds);
    }
    // Any invoice of this parent that somehow escaped the tenant sweep.
    await db.from("invoices").delete().eq("parent_id", parentId);

    // Wave 6 (RISK 6): marking-time package draws reference parent_packages, which
    // a test deletes after this; remove them before attendance and sessions go.
    const { data: tPkgs } = await db
      .from("parent_packages").select("id").eq("tenant_id", tenantId);
    const pkgIds = (tPkgs ?? []).map((r) => r.id as string);
    if (pkgIds.length) {
      await db.from("package_applications").delete().in("parent_package_id", pkgIds);
    }

    // 2. Students of this tenant (tracked + strays added by a test).
    const { data: tStudents } = await db
      .from("students").select("id").eq("tenant_id", tenantId);
    const studentSweep = [
      ...new Set([...(tStudents ?? []).map((r) => r.id as string), ...studentIds]),
    ];

    // 3. Attendance + sessions, by class so untracked sessions go too.
    const { data: tClasses } = await db
      .from("classes").select("id").eq("tenant_id", tenantId);
    const classSweep = [
      ...new Set([...(tClasses ?? []).map((r) => r.id as string), ...classIds]),
    ];

    if (classSweep.length) {
      const { data: tSessions } = await db
        .from("lesson_sessions").select("id").in("class_id", classSweep);
      const sessionSweep = [
        ...new Set([...(tSessions ?? []).map((r) => r.id as string), ...sessionIds]),
      ];
      if (sessionSweep.length) {
        await db.from("attendance").delete().in("lesson_session_id", sessionSweep);
        await db.from("lesson_sessions").delete().in("id", sessionSweep);
      }
      await db.from("student_class_enrolments").delete().in("class_id", classSweep);
    }

    if (studentSweep.length) {
      await db.from("student_class_enrolments").delete().in("student_id", studentSweep);
      await db.from("parent_students").delete().in("student_id", studentSweep);
      await db.from("students").delete().in("id", studentSweep);
    }

    if (classSweep.length) {
      await db.from("classes").delete().in("id", classSweep);
    }

    // 4. Tenant-scoped bookkeeping.
    await db.from("parent_tenant_balances").delete().eq("tenant_id", tenantId);
    await db.from("parent_tenants").delete().eq("tenant_id", tenantId);
    await db.from("audit_log").delete().eq("tenant_id", tenantId);
    await db.from("billing_periods").delete().eq("tenant_id", tenantId);
    if (billingMonths.size) {
      await db.from("billing_periods").delete().in("billing_month", [...billingMonths]);
    }

    // 5. Users, then the tenant. BOTH errors are checked — silence here is how
    //    the leak went unnoticed in the first place.
    const { error: pErr } = await db.auth.admin.deleteUser(parentProfileId);
    const { error: cErr } = await db.auth.admin.deleteUser(coachProfileId);
    if (pErr || cErr) {
      throw new Error(
        `teardown could not remove users for tenant ${tenantId}: ${pErr?.message ?? ""} ${cErr?.message ?? ""}`
      );
    }

    const { error: tErr } = await db.from("tenants").delete().eq("id", tenantId);
    if (tErr) {
      throw new Error(
        `teardown left tenant ${tenantId} behind: ${tErr.message}. Something still references it.`
      );
    }
  }

  async function addUnclaimedStudent(
    opts: {
      name?: string;
      classId?: string;
      enrolment?: "trial" | "ongoing" | "none";
      on?: string;
    } = {}
  ): Promise<string> {
    const targetClass = opts.classId ?? classId;
    const enrolment = opts.enrolment ?? "ongoing";

    if (enrolment === "trial" && !opts.on) {
      // Same spirit as newScenario throwing on a zero-lesson scenario: a trial
      // enrolment without its date is meaningless, and defaulting to "today"
      // would silently make the fixture's meaning drift with the real clock.
      throw new Error("addUnclaimedStudent({enrolment:'trial'}) requires `on`");
    }

    const { data: student, error } = await db
      .from("students")
      .insert({
        full_name: opts.name ?? `Unclaimed ${tag}`,
        tenant_id: tenantId,
        assignment_status: enrolment === "none" ? "unassigned" : "assigned",
      })
      .select("id")
      .single();
    if (error || !student) {
      throw new Error(`addUnclaimedStudent failed: ${error?.message}`);
    }
    studentIds.push(student.id as string);

    // Deliberately NO parent_students row. That absence is the whole fixture.

    if (enrolment !== "none") {
      const isTrial = enrolment === "trial";
      const { error: eErr } = await db.from("student_class_enrolments").insert({
        student_id: student.id,
        class_id: targetClass,
        ...(isTrial ? { enrolled_at: opts.on } : enrolExtra),
        unenrolled_at: isTrial ? opts.on : null,
        is_active: !isTrial,
      });
      if (eErr) throw new Error(`enrolling unclaimed student: ${eErr.message}`);
    }

    return student.id as string;
  }

  async function settle(
    sid: string,
    opts: {
      through: string;
      kind?: "paid_outside" | "written_off";
      amount?: number;
      reversed?: boolean;
    }
  ): Promise<string> {
    const kind = opts.kind ?? "paid_outside";
    const { data, error } = await db
      .from("student_settlements")
      .insert({
        tenant_id: tenantId,
        student_id: sid,
        settled_through: opts.through,
        kind,
        amount: kind === "paid_outside" ? (opts.amount ?? 30) : null,
        method: kind === "paid_outside" ? "PayNow" : null,
        recorded_by: coachProfileId,
        ...(opts.reversed
          ? { reversed_at: new Date().toISOString(), reversed_by: coachProfileId }
          : {}),
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`settle failed: ${error?.message}`);
    return data.id as string;
  }

  async function bookTrial(
    studentId: string,
    date: string,
    opts: { classId?: string; categoryId?: string } = {}
  ): Promise<string> {
    const cid = opts.classId ?? classId;
    // Written directly rather than through book_trial(): the RPC gates on
    // auth.uid(), and these tests run as service_role with no JWT. The row
    // shape is what the engine reads, and that is what is under test here —
    // the RPC's own refusals are pinned in pgTAP where a caller identity exists.
    const { data, error } = await db
      .from("trial_bookings")
      .insert({
        tenant_id: tenantId,
        student_id: studentId,
        class_id: cid,
        session_date: date,
        category_id: opts.categoryId ?? categoryId,
        booked_by: coachProfileId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`bookTrial failed: ${error?.message}`);
    return data.id as string;
  }

  async function bookMakeup(
    studentId: string,
    date: string,
    opts: { homeClassId: string; classId?: string; categoryId?: string }
  ): Promise<string> {
    // Direct insert, like bookTrial: the RPC gates on auth.uid() and these
    // tests run as service_role. The snapshots are the caller's to state —
    // that is the point of snapshots.
    const { data, error } = await db
      .from("makeup_bookings")
      .insert({
        tenant_id: tenantId,
        student_id: studentId,
        class_id: opts.classId ?? classId,
        session_date: date,
        category_id: opts.categoryId ?? categoryId,
        home_class_id: opts.homeClassId,
        booked_by: coachProfileId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(`bookMakeup failed: ${error?.message}`);
    return data.id as string;
  }

  async function setTrialRate(
    catId: string,
    rate: number,
    effectiveFrom: string
  ): Promise<void> {
    const { error } = await db.from("trial_rates").insert({
      tenant_id: tenantId,
      category_id: catId,
      rate,
      effective_from: effectiveFrom,
      created_by: coachProfileId,
    });
    if (error) throw new Error(`setTrialRate failed: ${error.message}`);
  }

  return {
    db,
    tag,
    now: scenarioNow,
    billingMonth,
    coachId,
    coachProfileId,
    tenantId,
    classId,
    locationId,
    categoryId,
    categoryId2,
    parentId,
    parentProfileId,
    studentId,
    classId2,
    studentId2,
    addSession,
    mark,
    addUnclaimedStudent,
    settle,
    bookTrial,
    bookMakeup,
    setTrialRate,
    setRate,
    creditBalance,
    tenantCreditBalance,
    completeMonth,
    teardown,
  };
}

/** Read an invoice row for a parent/month. */
/**
 * Read a parent's invoice for a month.
 *
 * `tenantId` is optional but MATTERS once a parent deals with more than one
 * business: there is now one invoice per parent PER TENANT per month, so an
 * unscoped maybeSingle() sees two rows and returns null. Pass it in any test
 * where the parent spans tenants.
 */
export async function getInvoice(
  db: SupabaseClient,
  parentId: string,
  billingMonth: string,
  tenantId?: string
) {
  let q = db
    .from("invoices")
    .select("id, gross_amount, package_applied, credit_applied, balance_adjustment, net_amount, status")
    .eq("parent_id", parentId)
    .eq("billing_month", billingMonth);
  if (tenantId) q = q.eq("tenant_id", tenantId);
  const { data } = await q.maybeSingle();
  if (!data) return null;
  return {
    id: data.id as string,
    gross: Number(data.gross_amount),
    package_applied: Number(data.package_applied),
    credit_applied: Number(data.credit_applied),
    balance_adjustment: Number(data.balance_adjustment),
    net: Number(data.net_amount),
    status: data.status as string,
  };
}

/**
 * Ledger invariants that must always hold after credit is applied:
 *   • each invoice's gross_amount == SUM(its invoice_items)
 *   • each invoice's credit_applied == SUM(credit_applications for it)
 *   • SUM(parent_tenant_balances) == SUM(note.amount − applied) across notes
 * Returns { ok, details } so tests can assert and print on failure.
 */
export async function checkInvariants(db: SupabaseClient, parentId: string) {
  const problems: string[] = [];

  const { data: invoices } = await db
    .from("invoices")
    .select("id, gross_amount, package_applied, credit_applied")
    .eq("parent_id", parentId);
  for (const inv of invoices ?? []) {
    // Gross must equal the line items backing it. This is what catches a
    // parent's second class being dropped: the invoice exists and looks
    // plausible, but its items don't add up to what was actually attended.
    const { data: lineItems } = await db
      .from("invoice_items")
      .select("amount")
      .eq("invoice_id", inv.id);
    const itemsSum = (lineItems ?? []).reduce((s, i) => s + Number(i.amount), 0);
    if (Math.abs(itemsSum - Number(inv.gross_amount)) > 0.001) {
      problems.push(
        `invoice ${inv.id}: gross_amount=${inv.gross_amount} but SUM(invoice_items)=${itemsSum}`
      );
    }

    const { data: apps } = await db
      .from("credit_applications")
      .select("amount")
      .eq("invoice_id", inv.id);
    const sum = (apps ?? []).reduce((s, a) => s + Number(a.amount), 0);
    if (Math.abs(sum - Number(inv.credit_applied)) > 0.001) {
      problems.push(
        `invoice ${inv.id}: credit_applied=${inv.credit_applied} but SUM(applications)=${sum}`
      );
    }

    // Package invariant: the invoice's package_applied must equal the LIVE
    // (unreversed) package_applications against its items.
    const { data: invItems } = await db
      .from("invoice_items")
      .select("id")
      .eq("invoice_id", inv.id);
    const itemIds = (invItems ?? []).map((i) => i.id as string);
    if (itemIds.length) {
      const { data: pkgApps } = await db
        .from("package_applications")
        .select("amount")
        .in("invoice_item_id", itemIds)
        .is("reversed_at", null);
      const pkgSum = (pkgApps ?? []).reduce((s, a) => s + Number(a.amount), 0);
      const declared = Number(
        (inv as unknown as { package_applied?: number }).package_applied ?? 0
      );
      if (Math.abs(pkgSum - declared) > 0.001) {
        problems.push(
          `invoice ${inv.id}: package_applied=${declared} but SUM(live package_applications)=${pkgSum}`
        );
      }
    }
  }

  // Wave 6 (RISK 1): a lesson is funded at most once — no invoice line may share
  // (lesson_session_id, student_id) with a LIVE marking-time package draw.
  for (const inv of invoices ?? []) {
    const { data: lines } = await db
      .from("invoice_items")
      .select("lesson_session_id, student_id")
      .eq("invoice_id", inv.id);
    for (const l of lines ?? []) {
      const { data: drawn } = await db
        .from("package_applications")
        .select("id")
        .eq("lesson_session_id", l.lesson_session_id)
        .eq("student_id", l.student_id)
        .is("reversed_at", null);
      if (drawn?.length) {
        problems.push(
          `invoice ${inv.id}: lesson ${l.lesson_session_id}/${l.student_id} is invoiced AND drawn from a package`
        );
      }
    }
  }

  const { data: notes } = await db
    .from("credit_notes")
    .select("id, amount")
    .eq("parent_id", parentId);
  let sumRemaining = 0;
  for (const n of notes ?? []) {
    const { data: apps } = await db
      .from("credit_applications")
      .select("amount")
      .eq("credit_note_id", n.id);
    const used = (apps ?? []).reduce((s, a) => s + Number(a.amount), 0);
    sumRemaining += Number(n.amount) - used;
  }
  // Credit balances are per (parent, tenant). Summing them across the parent's
  // tenants is the right comparison against SUM(remaining across notes), which
  // is also across all their notes — the per-tenant split is asserted directly
  // by the cross-tenant credit test in core.test.ts.
  const { data: balances } = await db
    .from("parent_tenant_balances")
    .select("credit_balance")
    .eq("parent_id", parentId);
  const balance = (balances ?? []).reduce(
    (s, b) => s + Number(b.credit_balance),
    0
  );
  if (Math.abs(balance - sumRemaining) > 0.001) {
    problems.push(
      `SUM(parent_tenant_balances)=${balance} but SUM(remaining across notes)=${sumRemaining}`
    );
  }

  return { ok: problems.length === 0, problems };
}

export function unreadable(
  db: SupabaseClient,
  table: string,
): SupabaseClient {
  const failure = { data: null, error: { message: "stubbed failure" }, count: null };
  const chain: Record<string, unknown> = {
    then: (ok: (v: unknown) => unknown, no?: (e: unknown) => unknown) =>
      Promise.resolve(failure).then(ok, no),
  };
  for (const m of ["select", "single", "maybeSingle", "eq", "in", "is", "gt", "order", "limit"]) {
    chain[m] = () => chain;
  }
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "from") return Reflect.get(target, prop, receiver);
      return (name: string) => {
        const real = target.from(name);
        if (name !== table) return real;
        return new Proxy(real, {
          get: (b, p) => {
            if (p === "select") return () => chain;
            const v = Reflect.get(b, p);
            return typeof v === "function" ? v.bind(b) : v;
          },
        });
      };
    },
  }) as SupabaseClient;
}

export function withBadLineItem(db: SupabaseClient): SupabaseClient {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "rpc") return Reflect.get(target, prop, receiver);
      return (fn: string, args: Record<string, unknown>) => {
        if (fn !== "create_invoice_with_items") return target.rpc(fn, args);
        const items = args.p_items as Record<string, unknown>[];
        return target.rpc(fn, {
          ...args,
          p_items: items.map((i, n) =>
            n === items.length - 1 ? { ...i, student_id: "00000000-0000-4000-8000-000000000000" } : i
          ),
        });
      };
    },
  }) as SupabaseClient;
}
